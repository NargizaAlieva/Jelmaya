import pytest

from backend import config, correct


def pairs(errors, station="UCFM"):
    return [
        {
            "station": station, "name": "Bishkek", "lat": 43.0, "lon": 74.5,
            "date": f"2026-12-{day + 1:02d}", "temperature": error, "wind": None,
        }
        for day, error in enumerate(errors)
    ]


def test_constant_error_is_learned_carefully():
    learned = correct.train(pairs([4.0] * 20))["UCFM"]["temperature"]
    assert learned["bias"] == pytest.approx(4 * 20 / 25)
    assert learned["error_after"] < learned["error_before"] == 4.0


def test_short_history_gives_no_correction():
    assert correct.train(pairs([4.0] * 13)) == {}


def test_correction_that_fails_on_recent_days_is_rejected():
    assert correct.train(pairs([4.0] * 14 + [-4.0] * 6)) == {}
    assert correct.train(pairs([2.0, -2.0] * 10)) == {}


LEARNED = {"UCFM": {"name": "Bishkek", "lat": 43.0, "lon": 74.5, "temperature": {"bias": 2.0}}}


def test_correction_fades_with_distance():
    assert correct.correction_for(LEARNED, 43.0, 74.5)["temperature"] == -2.0
    assert correct.correction_for(LEARNED, 43.18, 74.5)["temperature"] == pytest.approx(-1.0, abs=0.1)
    assert correct.correction_for(LEARNED, 43.4, 74.5) is None
    assert correct.correction_for({}, 43.0, 74.5) is None


def test_distance():
    assert correct.distance_km(42.87, 74.59, 43.24, 76.89) == pytest.approx(191, abs=3)


def test_values_stay_physical():
    forecast = {"hours": [
        {"temperature": 1.0, "wind_speed": 0.5, "wind_direction": 90, "wind_gust": 0.6},
        {"temperature": 1.0, "wind_speed": 0.0, "wind_direction": None, "wind_gust": 0.4},
    ]}
    down = correct.apply(forecast, {"station": "x", "temperature": -2.0, "wind": -3.0})["hours"]
    assert (down[0]["temperature"], down[0]["wind_speed"]) == (-1.0, 0.1)
    up = correct.apply(forecast, {"station": "x", "wind": 2.0})["hours"]
    assert (up[0]["wind_speed"], up[0]["wind_gust"]) == (2.5, 2.5)
    assert up[1]["wind_speed"] == 0.0
    assert forecast["hours"][0]["temperature"] == 1.0


def test_damaged_file_is_ignored(empty_data):
    config.CORRECTIONS_FILE.write_text("{", encoding="utf-8")
    assert correct.load() == {}
