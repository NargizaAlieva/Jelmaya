import json
from datetime import datetime

import numpy as np
import pytest

from backend import config, update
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
    assert len(list(tmp_path.glob("*.png"))) == 4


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
