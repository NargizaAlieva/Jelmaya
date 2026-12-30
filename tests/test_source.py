from datetime import datetime

import pytest
import requests

from backend.sources import ecmwf


class FakeClient:
    def __init__(self, source):
        self.source = source

    def latest(self, **request):
        if self.source == "broken":
            raise ConnectionError("down")
        return datetime(2026, 12, 30, 0)

    def retrieve(self, target, **request):
        if self.source == "broken":
            with open(target, "wb") as file:
                file.write(b"partial")
            raise ConnectionError("down")
        with open(target, "ab") as file:
            file.write(self.source.encode())


def test_latest_run_uses_next_source():
    run = ecmwf.latest_run(sources=("broken", "aws"), client_factory=FakeClient)
    assert run == datetime(2026, 12, 30, 0)


def test_download_drops_partial_file_before_retry(tmp_path):
    target = tmp_path / "raw" / "run.grib2"
    ecmwf.download(datetime(2026, 12, 30), target, ("broken", "aws"), FakeClient)
    assert target.read_bytes() == b"aws"


def test_all_sources_failing_raises():
    with pytest.raises(RuntimeError):
        ecmwf.latest_run(sources=("broken",), client_factory=FakeClient)


def test_request_asks_only_for_surface_fields():
    request = ecmwf.build_request()
    assert request["levtype"] == "sfc"
    assert request["param"] == ["10u", "10v", "2t", "10fg", "tp", "tcc", "msl"]
    assert request["step"][-1] == 72


def test_every_request_has_a_time_limit(monkeypatch):
    seen = []

    def send(self, method, url, **options):
        seen.append(options["timeout"])
        raise requests.ConnectTimeout()

    monkeypatch.setattr(requests.Session, "request", send)
    session = ecmwf.make_client("google").session
    for options in ({}, {"timeout": None}, {"timeout": 5}):
        with pytest.raises(requests.ConnectTimeout):
            session.get("https://example.test", **options)
    assert seen == [ecmwf.TIMEOUT, ecmwf.TIMEOUT, 5]
