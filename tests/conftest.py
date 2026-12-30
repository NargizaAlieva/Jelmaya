from datetime import datetime

import numpy as np
import pytest

from backend import config
from backend.processing import encode
from backend.processing.decode import Field, Grid

GRID = Grid(width=3, height=2, north=43.0, west=74.0, dx=0.5, dy=0.5)


def publish_run(run, warmer=0.0):
    run_dir = config.RUNS_DIR / run.strftime("%Y%m%d%H")
    run_dir.mkdir(parents=True)
    steps = (0, 3)
    base = np.arange(6, dtype=np.float32).reshape(2, 3)
    writer = encode.PointWriter(run_dir, GRID, steps)
    for step in steps:
        fields = {
            "10u": base * 0 + 3,
            "10v": base * 0 + 4,
            "2t": base + step + warmer,
            "10fg": base * 0 + 9.5,
            "tp": base / 10,
            "tcc": base * 20,
            "msl": base + 1020.4,
        }
        for param, values in fields.items():
            writer.write(Field(param, step, GRID, values))
        for layer, spec in config.LAYERS.items():
            encode.write_layer(run_dir, layer, step, [fields[param] for param in spec["params"]])
    writer.close()
    encode.write_meta(run_dir, run, GRID, steps)
    return run_dir


@pytest.fixture
def empty_data(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DATA_DIR", tmp_path)
    monkeypatch.setattr(config, "RAW_DIR", tmp_path / "raw")
    monkeypatch.setattr(config, "RUNS_DIR", tmp_path / "runs")
    monkeypatch.setattr(config, "ARCHIVE_DIR", tmp_path / "archive")
    monkeypatch.setattr(config, "OBSERVATIONS_DIR", tmp_path / "observations")
    monkeypatch.setattr(config, "ACCURACY_FILE", tmp_path / "accuracy.json")
    monkeypatch.setattr(config, "CORRECTIONS_FILE", tmp_path / "corrections.json")
    monkeypatch.setattr(config, "LOCK_FILE", tmp_path / "update.lock")
    return config.RUNS_DIR


@pytest.fixture
def runs(empty_data):
    publish_run(datetime(2026, 12, 30, 0))
    publish_run(datetime(2026, 12, 30, 18), warmer=10.0)
    return empty_data
