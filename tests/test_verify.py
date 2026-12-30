from datetime import datetime, timedelta, timezone

import pytest

from backend import archive, config, observations, scheduler, verify

RUN = datetime(2026, 12, 30, 0, tzinfo=timezone.utc)
NOW = RUN + timedelta(hours=5)


def seen(temperature, speed=5.0, direction=217, station="UCFM"):
    return {
        "station": station,
        "name": "Bishkek, C, KG",
        "lat": 42.6,
        "lon": 74.9,
        "elevation": 632,
        "temperature": temperature,
        "wind_speed": speed,
        "wind_direction": direction,
    }


@pytest.fixture
def archived(runs):
    archive.save_missing()


def test_errors_are_forecast_minus_observation(archived, monkeypatch):
    items = {RUN + timedelta(hours=3): [seen(6.0, 3.0, 350)], RUN - timedelta(hours=21): [seen(1.0)]}
    monkeypatch.setattr(observations.metar, "observations", None)
    collect = observations.collect
    monkeypatch.setattr(
        observations, "collect", lambda moments, now: collect(moments, now, items.__getitem__)
    )

    report = verify.refresh(NOW)

    day = report["days"]["1"]
    assert report["pairs"] == 1
    assert day["temperature"] == {"count": 1, "error": 2.0, "bias": 2.0, "naive_error": 5.0}
    assert day["wind"] == {"count": 1, "error": 2.0, "bias": 2.0, "naive_error": 2.0}
    assert day["direction"]["error"] == 133
    assert "Bishkek" in verify.format_report(report)


def test_forecast_and_naive_are_compared_on_same_cases():
    pairs = [
        {"temperature": 1.0, "temperature_naive": 4.0},
        {"temperature": 9.0, "temperature_naive": None},
    ]
    assert verify.summary(pairs, "temperature") == {
        "count": 1, "error": 1.0, "bias": 1.0, "naive_error": 4.0,
    }


@pytest.mark.parametrize("first, second, error", [(350, 10, 20), (10, 350, 20), (0, 180, 180), (90, 90, 0)])
def test_direction_error_goes_the_short_way(first, second, error):
    assert verify.direction_error(first, second) == error


def test_naive_forecast_uses_only_known_observations(archived):
    for step in (3, 24, 27, 48, 72):
        assert step - 24 * verify.lead_day(step) <= 0


def test_only_recent_past_moments_are_requested_once(empty_data):
    asked = []

    def fetch(moment):
        asked.append(moment)
        return [seen(1.0)]

    moments = [RUN, RUN + timedelta(hours=4, minutes=30), RUN - timedelta(days=30)]
    assert observations.collect(moments, NOW, fetch) == 1
    assert observations.collect(moments, NOW, fetch) == 0
    assert asked == [RUN]
    assert observations.load(RUN)["UCFM"]["temperature"] == 1.0


def test_failed_request_is_retried_later(empty_data):
    def fail(moment):
        raise OSError("504")

    assert observations.collect([RUN], NOW, fail) == 0
    assert observations.collect([RUN], NOW, lambda moment: [seen(1.0)]) == 1


def test_nothing_to_compare(empty_data):
    config.DATA_DIR.mkdir(exist_ok=True)
    assert "нечего" in verify.format_report(verify.refresh(NOW))


def test_accuracy_failure_does_not_stop_updates(monkeypatch):
    def fail():
        raise ValueError("плохой архив")

    monkeypatch.setattr(verify, "refresh", fail)
    scheduler.check_accuracy()
