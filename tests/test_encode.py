import numpy as np
import pytest
from PIL import Image

from backend import config
from backend.processing import encode
from backend.processing.decode import Field, Grid

GRID = Grid(width=4, height=2, north=45, west=-180, dx=90, dy=90)
WIND = config.LAYERS["wind"]


def restore(channel, low, high):
    return channel / 255 * (high - low) + low


def test_wind_png_keeps_both_components(tmp_path):
    u = np.linspace(-40, 40, 8).reshape(2, 4)
    v = -u / 2

    encode.write_layer(tmp_path, "wind", 3, [u, v])

    pixels = np.asarray(Image.open(encode.layer_path(tmp_path, "wind", 3)), dtype=float)
    np.testing.assert_allclose(restore(pixels[..., 0], WIND["min"], WIND["max"]), u, atol=0.26)
    np.testing.assert_allclose(restore(pixels[..., 1], WIND["min"], WIND["max"]), v, atol=0.26)


def test_calm_wind_stays_zero():
    code = encode.quantize(np.zeros(1), WIND["min"], WIND["max"])
    assert restore(code.astype(float), WIND["min"], WIND["max"])[0] == 0


def test_pack_rejects_values_out_of_range():
    with pytest.raises(ValueError):
        encode.pack(np.array([1013.25]), 0.01)
    np.testing.assert_array_equal(encode.pack(np.array([1013.2]), 0.1), [10132])


def test_temperature_png_is_single_channel(tmp_path):
    values = np.linspace(-50, 45, 8).reshape(2, 4)

    encode.write_layer(tmp_path, "temperature", 0, [values])

    pixels = np.asarray(Image.open(encode.layer_path(tmp_path, "temperature", 0)), dtype=float)
    np.testing.assert_allclose(restore(pixels, -90, 65), values, atol=0.31)


def test_point_arrays_are_indexed_by_step(tmp_path):
    values = np.linspace(-10, 10, 8, dtype=np.float32).reshape(2, 4)
    writer = encode.PointWriter(tmp_path, GRID, [0, 3])

    writer.write(Field("2t", 3, GRID, values))
    writer.close()

    stored = np.load(tmp_path / "t2m.npy")
    np.testing.assert_allclose(stored[:, :, 1] * 0.01, values, atol=0.006)
    assert not stored[:, :, 0].any()
