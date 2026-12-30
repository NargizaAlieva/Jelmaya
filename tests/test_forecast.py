import json

import pytest

from backend import forecast


@pytest.mark.parametrize(
    "u, v, direction",
    [(0, -5, 0), (-5, 0, 90), (0, 5, 180), (5, 0, 270), (0.01, -5, 0)],
)
def test_direction_is_where_wind_comes_from(u, v, direction):
    assert forecast.wind(u, v) == (5.0, direction)


def test_calm_has_no_direction():
    assert forecast.wind(0.01, 0.01) == (0.0, None)


def test_forecast_uses_nearest_grid_point(runs):
    result = forecast.point_forecast("2026123018", 42.6, 74.9)

    assert result["grid_point"] == {"lat": 42.5, "lon": 75.0}
    assert [hour["temperature"] for hour in result["hours"]] == [15.0, 18.0]
    assert [hour["time"] for hour in result["hours"]] == ["2026-12-30T18:00Z", "2026-12-30T21:00Z"]
    first = result["hours"][0]
    assert (first["wind_speed"], first["wind_gust"]) == (5.0, 9.5)
    assert (first["precipitation"], first["cloud_cover"], first["pressure"]) == (0.5, 100, 1025.4)
    assert set(first) - {"time", "step"} == set(result["units"])


def test_forecast_without_new_variables_still_works(runs):
    path = runs / "2026123018" / "meta.json"
    meta = json.loads(path.read_text(encoding="utf-8"))
    for name in ("gust", "precipitation", "cloud", "pressure"):
        del meta["variables"][name]
    path.write_text(json.dumps(meta), encoding="utf-8")

    first = forecast.point_forecast("2026123018", 42.6, 74.9)["hours"][0]
    assert first["temperature"] == 15.0
    assert "pressure" not in first


@pytest.mark.parametrize("lat, lon", [(43.3, 74), (42.2, 74), (43, 73.7), (43, 75.3)])
def test_point_outside_map_is_rejected(runs, lat, lon):
    with pytest.raises(forecast.OutsideRegion):
        forecast.point_forecast("2026123018", lat, lon)
