from dataclasses import dataclass, replace

from backend.processing.decode import Grid


@dataclass(frozen=True)
class Region:
    south: float
    north: float
    west: float
    east: float


CENTRAL_ASIA = Region(south=35.0, north=56.0, west=46.0, east=88.0)


def crop(field, region):
    grid = field.grid
    top = round((grid.north - region.north) / grid.dy)
    bottom = round((grid.north - region.south) / grid.dy)
    left = round((region.west - grid.west) / grid.dx)
    right = round((region.east - grid.west) / grid.dx)
    if not (0 <= top <= bottom < grid.height and 0 <= left <= right < grid.width):
        raise ValueError(f"Регион {region} выходит за пределы сетки {grid}")

    cropped = Grid(
        width=right - left + 1,
        height=bottom - top + 1,
        north=round(grid.north - top * grid.dy, 6),
        west=round(grid.west + left * grid.dx, 6),
        dx=grid.dx,
        dy=grid.dy,
    )
    values = field.values[top : bottom + 1, left : right + 1].copy()
    return replace(field, grid=cropped, values=values)
