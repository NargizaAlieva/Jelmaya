from dataclasses import dataclass

import eccodes
import numpy as np

from backend import config


@dataclass(frozen=True)
class Grid:
    width: int
    height: int
    north: float
    west: float
    dx: float
    dy: float


@dataclass(frozen=True)
class Field:
    param: str
    step: int
    grid: Grid
    values: np.ndarray


def read_field(message):
    param = eccodes.codes_get(message, "shortName")
    width = eccodes.codes_get(message, "Ni")
    height = eccodes.codes_get(message, "Nj")
    if eccodes.codes_get(message, "jScansPositively") or eccodes.codes_get(message, "iScansNegatively"):
        raise ValueError(f"{param}: неожиданный порядок точек сетки")

    values = eccodes.codes_get_values(message).reshape(height, width)
    if eccodes.codes_get(message, "bitmapPresent") and eccodes.codes_get(message, "numberOfMissing"):
        raise ValueError(f"{param}: в поле есть пропуски")
    if not np.isfinite(values).all():
        raise ValueError(f"{param}: в поле есть нечисловые значения")

    dx = eccodes.codes_get(message, "iDirectionIncrementInDegrees")
    dy = eccodes.codes_get(message, "jDirectionIncrementInDegrees")
    first_lon = eccodes.codes_get(message, "longitudeOfFirstGridPointInDegrees")
    lons = (first_lon + dx * np.arange(width) + 180) % 360 - 180
    shift = int(np.argmin(lons))
    values = np.roll(values, -shift, axis=1)

    grid = Grid(
        width=width,
        height=height,
        north=eccodes.codes_get(message, "latitudeOfFirstGridPointInDegrees"),
        west=float(lons[shift]),
        dx=dx,
        dy=dy,
    )
    spec = config.VARIABLES[param]
    return Field(
        param=param,
        step=int(eccodes.codes_get(message, "endStep")),
        grid=grid,
        values=(values * spec["factor"] + spec["offset"]).astype(np.float32),
    )


def iter_fields(path):
    with open(path, "rb") as file:
        while True:
            message = eccodes.codes_grib_new_from_file(file)
            if message is None:
                return
            try:
                field = read_field(message)
            finally:
                eccodes.codes_release(message)
            yield field
