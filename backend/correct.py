import json
import logging
import math

import numpy as np

from backend import config

log = logging.getLogger(__name__)

VARIABLES = ("temperature", "wind")
MIN_DAYS = 14
SHRINK_DAYS = 5
TEST_SHARE = 0.3
MIN_GAIN = 0.05
FULL_KM = 10
LIMIT_KM = 30
EARTH_KM = 6371


def bias_of(pairs, name):
    days = len({pair["date"] for pair in pairs})
    if not days:
        return 0.0
    mean = float(np.mean([pair[name] for pair in pairs]))
    return mean * days / (days + SHRINK_DAYS)


def error_of(pairs, name, bias=0.0):
    return float(np.mean([abs(pair[name] - bias) for pair in pairs]))


def learn(pairs, name):
    known = [pair for pair in pairs if pair[name] is not None]
    dates = sorted({pair["date"] for pair in known})
    if len(dates) < MIN_DAYS:
        return None
    border = dates[-max(1, round(len(dates) * TEST_SHARE))]
    past = [pair for pair in known if pair["date"] < border]
    recent = [pair for pair in known if pair["date"] >= border]
    before = error_of(recent, name)
    after = error_of(recent, name, bias_of(past, name))
    if after > before * (1 - MIN_GAIN):
        return None
    return {
        "bias": round(bias_of(known, name), 2),
        "error_before": round(before, 2),
        "error_after": round(after, 2),
    }


def train(pairs):
    stations = {}
    for pair in pairs:
        stations.setdefault(pair["station"], []).append(pair)
    learned = {}
    for station, items in sorted(stations.items()):
        found = {name: learn(items, name) for name in VARIABLES}
        found = {name: value for name, value in found.items() if value}
        if found:
            last = items[-1]
            learned[station] = {
                "name": last["name"],
                "lat": last["lat"],
                "lon": last["lon"],
                **found,
            }
    return learned


def save(learned):
    text = json.dumps(learned, ensure_ascii=False, indent=2)
    config.CORRECTIONS_FILE.write_text(text, encoding="utf-8")


def load():
    try:
        return json.loads(config.CORRECTIONS_FILE.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}
    except ValueError as error:
        log.warning("Файл поправок повреждён: %s", error)
        return {}


def distance_km(lat1, lon1, lat2, lon2):
    first, second = math.radians(lat1), math.radians(lat2)
    height = math.sin((second - first) / 2) ** 2
    width = math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 2 * EARTH_KM * math.asin(math.sqrt(height + math.cos(first) * math.cos(second) * width))


def correction_for(learned, lat, lon):
    if not learned:
        return None
    station = min(
        learned.values(), key=lambda item: distance_km(lat, lon, item["lat"], item["lon"])
    )
    distance = distance_km(lat, lon, station["lat"], station["lon"])
    weight = min(1.0, (LIMIT_KM - distance) / (LIMIT_KM - FULL_KM))
    if weight <= 0:
        return None
    shifts = {
        name: round(-station[name]["bias"] * weight, 1) for name in VARIABLES if name in station
    }
    shifts = {name: shift for name, shift in shifts.items() if shift}
    if not shifts:
        return None
    return {"station": station["name"], "distance_km": round(distance), **shifts}


def apply(forecast, correction):
    if correction is None:
        return forecast
    hours = []
    for hour in forecast["hours"]:
        hour = dict(hour)
        hour["temperature"] = round(hour["temperature"] + correction.get("temperature", 0), 1)
        if hour["wind_direction"] is not None:
            hour["wind_speed"] = round(max(0.1, hour["wind_speed"] + correction.get("wind", 0)), 1)
        if "wind_gust" in hour:
            hour["wind_gust"] = max(hour["wind_gust"], hour["wind_speed"])
        hours.append(hour)
    return {**forecast, "hours": hours, "correction": correction}
