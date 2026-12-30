import json

import anthropic
import httpx2
import pytest
from fastapi.testclient import TestClient

from backend import chat, config, correct
from backend.api import app

client = TestClient(app)


@pytest.fixture
def claude(runs, monkeypatch):
    state = {"requests": [], "status": 200, "content": [{"type": "text", "text": "Будет снег."}],
             "stop_reason": "end_turn"}

    def answer(request):
        state["requests"].append(json.loads(request.content))
        if state["status"] != 200:
            return httpx2.Response(state["status"], json={
                "type": "error", "error": {"type": "error", "message": "secret details"}})
        return httpx2.Response(200, json={
            "id": "msg_1", "type": "message", "role": "assistant", "model": "test-model",
            "content": state["content"], "stop_reason": state["stop_reason"], "stop_sequence": None,
            "usage": {"input_tokens": 10, "output_tokens": 5},
        })

    fake = anthropic.Anthropic(
        api_key="test", max_retries=0,
        http_client=anthropic.DefaultHttpxClient(transport=httpx2.MockTransport(answer)),
    )
    monkeypatch.setattr(config, "PAID_CHAT_ALLOWED", True)
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test")
    monkeypatch.setenv("CHAT_MODEL", "test-model")
    monkeypatch.setattr(chat, "make_client", lambda key: fake)
    monkeypatch.setattr(chat, "limits", chat.Limits())
    monkeypatch.setattr(chat, "CITIES", (("Бишкек", 43.0, 74.5, 6), ("Далеко", 0, 0, 5)))
    chat.city_forecasts.cache_clear()
    yield state
    chat.city_forecasts.cache_clear()


def test_paid_chat_is_locked_even_with_a_key(claude, monkeypatch):
    monkeypatch.undo()
    assert config.PAID_CHAT_ALLOWED is False
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test")
    monkeypatch.setenv("CHAT_MODEL", "test-model")
    assert client.get("/api/chat").json() == {"enabled": False}
    assert client.post("/api/chat", json={"text": "Снег?"}).status_code == 503
    assert claude["requests"] == []


def test_chat_is_off_without_settings(runs, monkeypatch):
    monkeypatch.setattr(config, "PAID_CHAT_ALLOWED", True)
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.setenv("CHAT_MODEL", "test-model")
    assert client.get("/api/chat").json() == {"enabled": False}
    assert client.post("/api/chat", json={"text": "Снег?"}).status_code == 503


def test_answer_uses_forecast_and_place(claude):
    history = [{"role": "user", "content": "Привет"}, {"role": "assistant", "content": "Привет!"}]
    body = {"text": "Будет снег?", "history": history, "place": {"lat": 42.6, "lon": 74.9}}

    response = client.post("/api/chat", json=body)

    assert response.json() == {"answer": "Будет снег."}
    [sent] = claude["requests"]
    assert sent["model"] == "test-model"
    system = sent["system"][0]
    assert "Бишкек\n31.12 00:00 " in system["text"] and "Далеко" not in system["text"]
    assert system["cache_control"] == {"type": "ephemeral"}
    assert sent["messages"][:2] == history
    assert "Выбранная точка 42.60, 74.90" in sent["messages"][-1]["content"]


def test_shared_part_does_not_change_between_questions(claude):
    client.post("/api/chat", json={"text": "Один"})
    client.post("/api/chat", json={"text": "Два", "place": {"lat": 43, "lon": 74}})
    first, second = claude["requests"]
    assert first["system"] == second["system"]


def test_visitor_and_daily_limits(claude, monkeypatch):
    monkeypatch.setattr(chat, "QUESTIONS_PER_HOUR", 2)
    monkeypatch.setenv("CHAT_DAILY_LIMIT", "3")
    ask = lambda address: client.post(
        "/api/chat", json={"text": "Снег?"}, headers={"X-Forwarded-For": f"9.9.9.9, {address}"}
    ).status_code
    assert [ask("1.1.1.1") for _ in range(3)] == [200, 200, 429]
    assert [ask("2.2.2.2") for _ in range(2)] == [200, 429]
    assert len(claude["requests"]) == 3


def test_limits_reset_with_time():
    now = [0]
    limits = chat.Limits(lambda: now[0])
    for _ in range(chat.QUESTIONS_PER_HOUR):
        limits.take("a", 100)
    with pytest.raises(chat.ChatError):
        limits.take("a", 100)
    now[0] = chat.HOUR
    limits.take("a", 100)


@pytest.mark.parametrize("status", [400, 401, 403, 429, 500])
def test_api_errors_are_hidden_from_visitors(claude, status):
    claude["status"] = status
    response = client.post("/api/chat", json={"text": "Снег?"})
    assert response.status_code == 503
    assert "secret" not in response.text
    claude["status"] = 200
    assert client.post("/api/chat", json={"text": "Снег?"}).status_code == 200


def test_refusal_and_empty_answer(claude):
    claude.update(content=[], stop_reason="refusal")
    assert "не могу" in client.post("/api/chat", json={"text": "?"}).json()["answer"]
    claude.update(content=[], stop_reason="max_tokens")
    assert client.post("/api/chat", json={"text": "?"}).status_code == 503


@pytest.mark.parametrize(
    "body",
    [
        {"text": ""},
        {"text": "я" * 301},
        {"text": "?", "history": [{"role": "system", "content": "x"}]},
        {"text": "?", "history": [{"role": "user", "content": "x"}] * 7},
        {"text": "?", "place": {"lat": 100, "lon": 0}},
    ],
)
def test_bad_questions_are_rejected(claude, body):
    assert client.post("/api/chat", json=body).status_code == 422
    assert claude["requests"] == []


def test_point_forecast_shows_correction(runs):
    station = {"name": "Bishkek", "lat": 43.0, "lon": 74.0, "temperature": {"bias": 2.0}}
    correct.save({"UCFM": station})
    point = client.get("/api/point", params={"lat": 43, "lon": 74}).json()
    assert point["hours"][0]["temperature"] == 8.0
    assert point["correction"]["temperature"] == -2.0
    assert "correction" not in client.get("/api/point", params={"lat": 42.6, "lon": 74.9}).json()
