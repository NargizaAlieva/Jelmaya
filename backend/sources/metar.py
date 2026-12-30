import json
import logging
import time
import urllib.parse
import urllib.request
from datetime import datetime

from backend.processing.region import CENTRAL_ASIA

log = logging.getLogger(__name__)

URL = "https://aviationweather.gov/api/data/metar"
HEADERS = {"User-Agent": "weather-verification/1.0"}
COUNTRIES = {"KZ", "KG", "UZ", "TJ", "TM"}
KNOT = 0.514444
TIMEOUT = 60
ATTEMPTS = 3
RETRY_AFTER = 5
MAX_OFFSET_MINUTES = 30


def request_reports(moment):
    region = CENTRAL_ASIA
    query = urllib.parse.urlencode(
        {
            "bbox": f"{region.south},{region.west},{region.north},{region.east}",
            "format": "json",
            "hours": 1,
            "date": moment.strftime("%Y%m%d_%H%M"),
        }
    )
    request = urllib.request.Request(f"{URL}?{query}", headers=HEADERS)
    for attempt in range(1, ATTEMPTS + 1):
        try:
            with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
                return json.loads(response.read() or b"[]")
        except (OSError, ValueError) as error:
            if attempt == ATTEMPTS:
                raise
            log.warning("Наблюдения не получены, попытка %s: %s", attempt, error)
            time.sleep(RETRY_AFTER * attempt)


def country(report):
    return report["name"].rsplit(", ", 1)[-1]


def within(value, low, high):
    return isinstance(value, (int, float)) and low <= value <= high


def parse(report):
    speed = report.get("wspd")
    direction = report.get("wdir")
    temperature = report.get("temp")
    return {
        "station": report["icaoId"],
        "name": report["name"],
        "lat": report["lat"],
        "lon": report["lon"],
        "elevation": report["elev"],
        "temperature": temperature if within(temperature, -60, 60) else None,
        "wind_speed": round(speed * KNOT, 1) if within(speed, 0, 120) else None,
        "wind_direction": direction % 360 if speed and within(direction, 0, 360) else None,
    }


def observations(moment, load=request_reports):
    nearest = {}
    for report in load(moment):
        if country(report) not in COUNTRIES:
            continue
        observed = datetime.fromtimestamp(report["obsTime"], moment.tzinfo)
        offset = abs((observed - moment).total_seconds()) / 60
        best = nearest.get(report["icaoId"])
        if offset <= MAX_OFFSET_MINUTES and (best is None or offset < best[0]):
            nearest[report["icaoId"]] = (offset, report)
    return [parse(report) for _, (_, report) in sorted(nearest.items())]
