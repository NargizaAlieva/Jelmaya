import io
import subprocess
import urllib.error
from datetime import datetime, timezone
from types import SimpleNamespace

import pytest

from backend import config, health, notify, scheduler

HOUR = 3600


class Outbox:
    def __init__(self):
        self.messages = []
        self.works = True

    def __call__(self, text):
        if self.works:
            self.messages.append(text)
        return self.works


def test_problem_is_reported_once_then_reminded_then_resolved():
    outbox = Outbox()
    reporter = scheduler.Reporter(outbox)
    problem = {"api": "API не отвечает"}

    reporter.report({}, 0)
    reporter.report(problem, 1 * HOUR)
    reporter.report(problem, 2 * HOUR)
    assert outbox.messages == ["API не отвечает"]
    reporter.report({**problem, "disk": "мало места"}, 3 * HOUR)
    assert len(outbox.messages) == 2
    reporter.report(problem, 28 * HOUR)
    assert len(outbox.messages) == 3
    reporter.report({}, 29 * HOUR)
    reporter.report({}, 30 * HOUR)
    assert outbox.messages[3:] == ["всё снова работает"]


def test_unsent_message_is_retried():
    outbox = Outbox()
    outbox.works = False
    reporter = scheduler.Reporter(outbox)
    reporter.report({"api": "API не отвечает"}, 0)
    outbox.works = True
    reporter.report({"api": "API не отвечает"}, 1)

    assert outbox.messages == ["API не отвечает"]


def test_single_failures_are_not_reported(empty_data, monkeypatch):
    monkeypatch.setattr(health, "disk_problem", lambda: None)
    assert scheduler.find_problems(2, "сеть") == {}
    assert set(scheduler.find_problems(3, "сеть")) == {"update", "data"}


def test_retries_slow_down():
    minutes = [scheduler.next_delay(failures) // 60 for failures in (0, 1, 2, 3, 4, 50)]
    assert minutes == [15, 15, 30, 60, 120, 120]


def test_stale_data_and_full_disk_are_problems(runs, monkeypatch):
    fresh = datetime(2026, 12, 31, 12, tzinfo=timezone.utc)
    stale = datetime(2026, 12, 31, 15, tzinfo=timezone.utc)
    assert health.data_problem(fresh) is None
    assert "21 ч" in health.data_problem(stale)

    monkeypatch.setattr(health.shutil, "disk_usage", lambda path: SimpleNamespace(free=1e9))
    assert "1.0 ГБ" in health.disk_problem()


def test_update_error_is_taken_from_the_log(monkeypatch, capsys):
    result = subprocess.CompletedProcess([], 1, stderr="a:  5%|▌ | 1/9\nRuntimeError: нет сети\n\n")
    monkeypatch.setattr(subprocess, "run", lambda *args, **kwargs: result)
    assert scheduler.run_update() == "RuntimeError: нет сети"
    assert capsys.readouterr().err == "RuntimeError: нет сети\n"


def test_hung_update_is_stopped(monkeypatch):
    def hang(*args, **kwargs):
        raise subprocess.TimeoutExpired("update", kwargs["timeout"])

    monkeypatch.setattr(subprocess, "run", hang)
    assert "60 мин" in scheduler.run_update()


@pytest.mark.parametrize("code, healthy", [(503, True), (500, False)])
def test_api_check_ignores_stale_data_answer(monkeypatch, code, healthy):
    def answer(url, timeout):
        raise urllib.error.HTTPError(url, code, "", {}, io.BytesIO())

    monkeypatch.setenv("API_HEALTH_URL", "http://api/api/health")
    monkeypatch.setattr(scheduler.urllib.request, "urlopen", answer)
    assert (scheduler.api_problem() is None) == healthy


def test_telegram_failure_hides_token(monkeypatch, caplog):
    def fail(request, timeout):
        raise OSError(request.full_url)

    monkeypatch.setenv("TELEGRAM_TOKEN", "test-token")
    monkeypatch.setenv("TELEGRAM_CHAT_ID", "1")
    monkeypatch.setattr(notify.urllib.request, "urlopen", fail)

    assert notify.send("сбой") is False
    assert "test-token" not in caplog.text
