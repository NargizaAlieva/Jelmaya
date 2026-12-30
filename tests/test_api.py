import io
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend import health
from backend.api import app

client = TestClient(app)


def test_runs_describe_grid_and_layers(runs):
    response = client.get("/api/runs")

    assert response.status_code == 200
    assert [run["id"] for run in response.json()] == ["2026123018", "2026123000"]
    assert response.json()[0]["layers"]["wind"] == {"min": -64.0, "max": 63.5}
    assert response.json()[0]["grid"]["width"] == 3


def test_layer_is_png(runs):
    response = client.get("/api/layers/2026123000/temperature/3.png")

    assert response.status_code == 200
    assert response.headers["content-type"] == "image/png"
    assert Image.open(io.BytesIO(response.content)).size == (3, 2)


def test_point_uses_latest_run_by_default(runs):
    latest = client.get("/api/point", params={"lat": 43, "lon": 74}).json()
    older = client.get("/api/point", params={"lat": 43, "lon": 74, "run": "2026123000"}).json()

    assert (latest["run"], latest["hours"][0]["temperature"]) == ("2026123018", 10.0)
    assert (older["run"], older["hours"][0]["temperature"]) == ("2026123000", 0.0)


@pytest.mark.parametrize(
    "url, status",
    [
        ("/api/layers/2026123000/snow/3.png", 404),
        ("/api/layers/2026123000/wind/6.png", 404),
        ("/api/layers/2026010100/wind/3.png", 404),
        ("/api/layers/..%2F2026123000/wind/3.png", 404),
        ("/api/point?lat=0&lon=0", 404),
        ("/api/point?lat=43&lon=74&run=2026010100", 404),
        ("/api/point?lat=95&lon=74", 422),
        ("/api/point?lat=nan&lon=74", 422),
        ("/api/point?lat=43", 422),
    ],
)
def test_bad_requests(runs, url, status):
    assert client.get(url).status_code == status


def test_health_reports_stale_data(runs, monkeypatch):
    moment = datetime(2026, 12, 31, 6, tzinfo=timezone.utc)
    monkeypatch.setattr(health, "current_time", lambda: moment)
    assert client.get("/api/health").json() == {"ok": True, "problem": None, "age_hours": 12.0}

    monkeypatch.setattr(health, "current_time", lambda: moment + timedelta(hours=9))
    response = client.get("/api/health")
    assert response.status_code == 503
    assert "устарел" in response.json()["problem"]


def test_no_data_yet(empty_data):
    assert client.get("/api/runs").json() == []
    assert client.get("/api/point?lat=43&lon=74").status_code == 503
