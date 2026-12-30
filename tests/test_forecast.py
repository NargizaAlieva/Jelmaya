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
    assert result["hours"][0]["wind_speed"] == 5.0


@pytest.mark.parametrize("lat, lon", [(43.3, 74), (42.2, 74), (43, 73.7), (43, 75.3)])
def test_point_outside_map_is_rejected(runs, lat, lon):
    with pytest.raises(forecast.OutsideRegion):
        forecast.point_forecast("2026123018", lat, lon)
