import numpy as np
import pytest

from backend import archive, config


def test_archive_keeps_exact_values(runs):
    expected = {
        path.stem: np.load(path) for path in (config.RUNS_DIR / "2026123000").glob("*.npy")
    }

    archive.save_missing()

    meta, arrays = archive.load_run("2026123000")
    assert meta["run"] == "2026-12-30T00:00Z"
    assert set(arrays) == set(expected) == {
        spec["name"] for spec in config.VARIABLES.values()
    }
    for name, values in expected.items():
        np.testing.assert_array_equal(arrays[name], values)


def test_every_run_is_saved_once(runs):
    saved = archive.save_missing()

    assert sorted(path.name for path in saved) == ["2026123000.npz", "2026123018.npz"]
    assert saved[0].parent == config.ARCHIVE_DIR / "2026" / "12"
    assert archive.save_missing() == []


def test_interrupted_save_leaves_no_file(runs, monkeypatch):
    def fail(*args, **kwargs):
        raise OSError("диск заполнен")

    monkeypatch.setattr(np, "savez_compressed", fail)
    with pytest.raises(OSError):
        archive.save_missing()

    assert [path for path in config.ARCHIVE_DIR.rglob("*") if path.is_file()] == []
