import json
from dataclasses import replace
from datetime import datetime

import numpy as np
import pytest

from backend import archive, config, lock, storage, update
from backend.processing import decode
from backend.processing.region import Region

GRID = decode.Grid(width=4, height=2, north=45, west=-180, dx=90, dy=90)
REGION = Region(south=-45, north=45, west=-90, east=90)
RUN = datetime(2026, 12, 30, 0)


def fake_fields(steps, params=config.PARAMS):
    values = np.ones((2, 4), dtype=np.float32)
    return [decode.Field(param, step, GRID, values) for step in steps for param in params]


def test_process_writes_layers_and_meta(tmp_path, monkeypatch):
    monkeypatch.setattr(decode, "iter_fields", lambda path: fake_fields([0, 3]))

    update.process("unused", tmp_path, RUN, steps=(0, 3), region=REGION)

    meta = json.loads((tmp_path / "meta.json").read_text(encoding="utf-8"))
    assert meta["run"] == "2026-12-30T00:00Z"
    assert meta["steps"] == [0, 3]
    assert (meta["grid"]["width"], meta["grid"]["west"]) == (3, -90)
    assert np.load(tmp_path / "t2m.npy").shape == (2, 3, 2)
    assert len(list(tmp_path.glob("*.png"))) == 2 * len(config.LAYERS)


def test_precipitation_is_split_by_period(tmp_path, monkeypatch):
    totals = {3: 1.0, 6: 1.04, 9: 4.0}

    def fields(path):
        for step in (6, 3, 9):
            for field in fake_fields([step]):
                if field.param == "tp":
                    field = replace(field, values=field.values * totals[step])
                yield field

    monkeypatch.setattr(decode, "iter_fields", fields)

    update.process("unused", tmp_path, RUN, steps=(3, 6, 9), region=REGION)

    amounts = np.load(tmp_path / "precipitation.npy")[0, 0] * 0.1
    np.testing.assert_allclose(amounts, [1.0, 0.0, 3.0], atol=0.01)


def test_process_rejects_incomplete_file(tmp_path, monkeypatch):
    monkeypatch.setattr(decode, "iter_fields", lambda path: fake_fields([0]))

    with pytest.raises(ValueError):
        update.process("unused", tmp_path, RUN, steps=(0, 3), region=REGION)

    assert not (tmp_path / "meta.json").exists()


def test_busy_run_is_left_intact(tmp_path):
    for name in ("2026122900", "2026122912", "2026123000"):
        (tmp_path / name).mkdir()
        (tmp_path / name / "meta.json").write_text("{}")
        np.save(tmp_path / name / "u10.npy", np.zeros(10))

    held = np.load(tmp_path / "2026122900" / "u10.npy", mmap_mode="r")
    update.remove_old_runs(tmp_path, keep=2)
    if (tmp_path / "2026122900").exists():
        assert len(list((tmp_path / "2026122900").iterdir())) == 2
    del held

    update.remove_old_runs(tmp_path, keep=2)
    assert sorted(p.name for p in tmp_path.iterdir()) == ["2026122912", "2026123000"]


def test_temp_dirs_are_removed(tmp_path):
    for name in ("2026123000", ".tmp-2026122800", ".tmp-old-2026122700"):
        (tmp_path / name).mkdir()

    update.remove_temp_dirs(tmp_path)

    assert [p.name for p in tmp_path.iterdir()] == ["2026123000"]


def test_only_newest_runs_are_kept(tmp_path):
    for name in ("2026122900", "2026122912", "2026123000", ".tmp-2026123012"):
        (tmp_path / name).mkdir()

    update.remove_old_runs(tmp_path, keep=2)

    assert sorted(p.name for p in tmp_path.iterdir()) == [".tmp-2026123012", "2026122912", "2026123000"]


@pytest.fixture
def small_forecast(empty_data, monkeypatch):
    downloads = []

    def download(run, target):
        downloads.append(target)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(b"GRIB")

    def process(path, run_dir, run):
        assert path.exists()
        write_run(path, run_dir, run, steps=(0, 3), region=REGION)

    write_run = update.process
    monkeypatch.setattr(decode, "iter_fields", lambda path: fake_fields([0, 3]))
    monkeypatch.setattr(update.ecmwf, "latest_run", lambda: RUN)
    monkeypatch.setattr(update.ecmwf, "download", download)
    monkeypatch.setattr(update, "process", process)
    return downloads


def test_update_publishes_archives_and_cleans_up(small_forecast):
    config.RAW_DIR.mkdir()
    (config.RAW_DIR / "2026122900.grib2.part").touch()
    (config.RAW_DIR / "mine.grib2").touch()

    update.update()
    update.update()

    assert len(small_forecast) == 1
    assert storage.list_runs() == ["2026123000"]
    assert archive.archive_path("2026123000").exists()
    assert [path.name for path in config.RAW_DIR.iterdir()] == ["mine.grib2"]


def test_raw_file_is_kept_on_request(small_forecast):
    update.update(keep_raw=True)
    assert [path.name for path in config.RAW_DIR.iterdir()] == ["2026123000.grib2"]


def test_lagging_mirror_does_not_bring_back_old_run(runs, small_forecast):
    update.update()
    assert small_forecast == []


def test_second_update_is_refused_while_first_runs(small_forecast):
    with lock.exclusive(config.LOCK_FILE):
        with pytest.raises(lock.Busy):
            update.update()
    update.update()
    assert len(small_forecast) == 1


def test_run_without_new_layers_is_downloaded_again(small_forecast):
    update.update()
    path = config.RUNS_DIR / "2026123000" / "meta.json"
    meta = json.loads(path.read_text(encoding="utf-8"))
    layers = dict(meta["layers"])
    del meta["layers"]["pressure"]
    path.write_text(json.dumps(meta), encoding="utf-8")

    update.update()

    assert storage.load_meta("2026123000")["layers"] == layers
    assert [item.name for item in config.RUNS_DIR.iterdir()] == ["2026123000"]
