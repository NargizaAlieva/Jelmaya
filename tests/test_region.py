import numpy as np
import pytest

from backend.processing.decode import Field, Grid
from backend.processing.region import CENTRAL_ASIA, Region, crop


def global_field(step):
    width, height = round(360 / step), round(180 / step) + 1
    grid = Grid(width=width, height=height, north=90.0, west=-180.0, dx=step, dy=step)
    lats = 90 - step * np.arange(height)
    lons = -180 + step * np.arange(width)
    values = (lats[:, None] * 1000 + lons[None, :]).astype(np.float64)
    return Field("2t", 0, grid, values)


@pytest.mark.parametrize("step, width, height", [(0.1, 421, 211), (0.25, 169, 85)])
def test_crop_keeps_values_at_their_coordinates(step, width, height):
    result = crop(global_field(step), CENTRAL_ASIA)

    grid = result.grid
    assert (grid.width, grid.height) == (width, height)
    assert (grid.north, grid.west) == (56.0, 46.0)
    assert result.values.shape == (height, width)
    np.testing.assert_allclose(result.values[0, 0], 56 * 1000 + 46)
    np.testing.assert_allclose(result.values[-1, -1], 35 * 1000 + 88)


def test_crop_outside_grid_is_rejected():
    with pytest.raises(ValueError):
        crop(global_field(0.25), Region(south=35, north=56, west=170, east=190))
