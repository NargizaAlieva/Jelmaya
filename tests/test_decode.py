import eccodes
import numpy as np
import pytest

from backend.processing.decode import iter_fields


def write_message(file, short_name, step, values, first_lon=180, last_lon=135):
    message = eccodes.codes_grib_new_from_samples("regular_ll_sfc_grib2")
    try:
        keys = {
            "Ni": 8,
            "Nj": 3,
            "latitudeOfFirstGridPointInDegrees": 45,
            "latitudeOfLastGridPointInDegrees": -45,
            "longitudeOfFirstGridPointInDegrees": first_lon,
            "longitudeOfLastGridPointInDegrees": last_lon,
            "iDirectionIncrementInDegrees": 45,
            "jDirectionIncrementInDegrees": 45,
            "shortName": short_name,
            "step": step,
            "bitsPerValue": 16,
        }
        for key, value in keys.items():
            eccodes.codes_set(message, key, value)
        eccodes.codes_set_values(message, values.ravel())
        eccodes.codes_write(message, file)
    finally:
        eccodes.codes_release(message)


def test_temperature_is_converted_to_celsius(tmp_path):
    path = tmp_path / "t.grib2"
    kelvin = np.linspace(250, 300, 24).reshape(3, 8)
    with path.open("wb") as file:
        write_message(file, "2t", 3, kelvin)

    (field,) = list(iter_fields(path))

    assert (field.param, field.step) == ("2t", 3)
    assert (field.grid.width, field.grid.height) == (8, 3)
    assert (field.grid.north, field.grid.west) == (45, -180)
    np.testing.assert_allclose(field.values, kelvin - 273.15, atol=0.01)


def test_units_are_converted(tmp_path):
    path = tmp_path / "units.grib2"
    with path.open("wb") as file:
        write_message(file, "msl", 3, np.full((3, 8), 101325.0))
        write_message(file, "tp", 3, np.full((3, 8), 0.0125))
        write_message(file, "tcc", 3, np.full((3, 8), 0.5))

    fields = list(iter_fields(path))

    assert [field.param for field in fields] == ["msl", "tp", "tcc"]
    assert [float(field.values[0, 0]) for field in fields] == pytest.approx([1013.25, 12.5, 50])


def test_grid_from_zero_longitude_is_shifted(tmp_path):
    path = tmp_path / "zero.grib2"
    values = np.arange(24, dtype=float).reshape(3, 8)
    with path.open("wb") as file:
        write_message(file, "10u", 0, values, first_lon=0, last_lon=315)

    (field,) = list(iter_fields(path))

    assert field.grid.west == -180
    np.testing.assert_allclose(field.values[0], [4, 5, 6, 7, 0, 1, 2, 3], atol=0.01)


def test_all_messages_are_read(tmp_path):
    path = tmp_path / "wind.grib2"
    values = np.arange(24, dtype=float).reshape(3, 8)
    with path.open("wb") as file:
        write_message(file, "10u", 0, values)
        write_message(file, "10v", 6, -values)

    fields = list(iter_fields(path))

    assert [(f.param, f.step) for f in fields] == [("10u", 0), ("10v", 6)]
    np.testing.assert_allclose(fields[1].values, -values, atol=0.01)
