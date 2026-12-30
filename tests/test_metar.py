import json
import urllib.error
from datetime import datetime, timedelta, timezone

import pytest

from backend.sources import metar

MOMENT = datetime(2026, 12, 30, 6, tzinfo=timezone.utc)


def report(station="UCFM", minutes=0, **changes):
    return {
        "icaoId": station,
        "obsTime": int((MOMENT - timedelta(minutes=minutes)).timestamp()),
        "name": "Bishkek/Manas Intl, C, KG",
        "lat": 43.061,
        "lon": 74.478,
        "elev": 632,
        "temp": -11,
        "wdir": 200,
        "wspd": 10,
        **changes,
    }


def test_nearest_report_is_used_and_units_are_converted():
    reports = [report(minutes=30, temp=-9), report(minutes=0), report(minutes=20, temp=-5)]

    [item] = metar.observations(MOMENT, lambda moment: reports)

    assert (item["station"], item["temperature"]) == ("UCFM", -11)
    assert (item["wind_speed"], item["wind_direction"]) == (5.1, 200)


def test_other_countries_and_old_reports_are_skipped():
    reports = [report("UNNT", name="Novosibirsk, NS, RU"), report(minutes=45)]
    assert metar.observations(MOMENT, lambda moment: reports) == []


@pytest.mark.parametrize(
    "changes, speed, direction",
    [
        ({"wdir": "VRB", "wspd": 2}, 1.0, None),
        ({"wdir": 0, "wspd": 0}, 0.0, None),
        ({"wdir": 360}, 5.1, 0),
        ({"wdir": None, "wspd": None}, None, None),
    ],
)
def test_unclear_wind(changes, speed, direction):
    [item] = metar.observations(MOMENT, lambda moment: [report(**changes)])
    assert (item["wind_speed"], item["wind_direction"]) == (speed, direction)


@pytest.mark.parametrize("value", [None, 99, "M"])
def test_impossible_temperature_is_dropped(value):
    [item] = metar.observations(MOMENT, lambda moment: [report(temp=value)])
    assert item["temperature"] is None


def test_request_is_repeated_after_failure(monkeypatch):
    calls = []

    class Response:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self):
            return json.dumps([report()]).encode()

    def answer(request, timeout):
        calls.append(request.full_url)
        if len(calls) == 1:
            raise urllib.error.URLError("504")
        return Response()

    monkeypatch.setattr(metar.urllib.request, "urlopen", answer)
    monkeypatch.setattr(metar.time, "sleep", lambda seconds: None)

    assert len(metar.request_reports(MOMENT)) == 1
    assert "date=20261230_0600" in calls[1]
