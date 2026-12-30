from datetime import datetime, timedelta

import numpy as np

from backend import storage


class OutsideRegion(LookupError):
    pass


def nearest_cell(grid, lat, lon):
    row = round((grid["north"] - lat) / grid["dy"])
    col = round((lon - grid["west"]) / grid["dx"])
    if not (0 <= row < grid["height"] and 0 <= col < grid["width"]):
        raise OutsideRegion("Точка находится за пределами карты")
    return row, col


def wind(u, v):
    speed = round(float(np.hypot(u, v)), 1)
    if speed == 0:
        return speed, None
    direction = round(float(270 - np.degrees(np.arctan2(v, u)))) % 360
    return speed, direction


def point_forecast(run_id, lat, lon):
    meta = storage.load_meta(run_id)
    grid = meta["grid"]
    row, col = nearest_cell(grid, lat, lon)
    series = storage.read_series(run_id, meta, row, col)
    start = datetime.strptime(meta["run"], "%Y-%m-%dT%H:%MZ")

    hours = []
    for index, step in enumerate(meta["steps"]):
        speed, direction = wind(series["u10"][index], series["v10"][index])
        hours.append(
            {
                "time": (start + timedelta(hours=step)).strftime("%Y-%m-%dT%H:%MZ"),
                "step": step,
                "temperature": round(float(series["t2m"][index]), 1),
                "wind_speed": speed,
                "wind_direction": direction,
            }
        )
    return {
        "run": run_id,
        "requested": {"lat": lat, "lon": lon},
        "grid_point": {
            "lat": round(grid["north"] - row * grid["dy"], 4),
            "lon": round(grid["west"] + col * grid["dx"], 4),
        },
        "units": {"temperature": "°C", "wind_speed": "m/s", "wind_direction": "°"},
        "hours": hours,
        "attribution": meta["attribution"],
    }
