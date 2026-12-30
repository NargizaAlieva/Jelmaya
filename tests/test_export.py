import json

import numpy as np
import pytest

from backend import config, export


def test_latest_run_is_exported(runs, tmp_path, monkeypatch):
    monkeypatch.setattr(export, "BLOCK", 2)
    target = tmp_path / "data"

    assert export.export_latest(target) == "2026123018"

    [run] = json.loads((target / "runs.json").read_text(encoding="utf-8"))
    assert (run["id"], run["block"], run["run"]) == ("2026123018", 2, "2026-12-30T18:00Z")
    assert len(list((target / run["id"]).glob("*.png"))) == 2 * len(config.LAYERS)
    points = target / run["id"] / "points"
    assert sorted(path.name for path in points.iterdir()) == ["0_0.bin", "0_1.bin"]
    edge = np.fromfile(points / "0_1.bin", dtype="<i2").reshape(len(run["variables"]), 2, 1, 2)
    for index, name in enumerate(run["variables"]):
        source = np.load(config.RUNS_DIR / run["id"] / f"{name}.npy")
        np.testing.assert_array_equal(edge[index], source[:, 2:])


def test_nothing_to_export(empty_data, tmp_path):
    with pytest.raises(RuntimeError):
        export.export_latest(tmp_path / "data")
