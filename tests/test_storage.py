import shutil

import pytest

from backend import storage


def test_runs_are_listed_newest_first(runs):
    (runs / ".tmp-2026123100").mkdir()
    (runs / "2026123106").mkdir()

    assert storage.list_runs() == ["2026123018", "2026123000"]


def test_no_data_directory_means_no_runs(empty_data):
    assert storage.list_runs() == []


@pytest.mark.parametrize("run_id", ["2026010100", "..", "../2026123000", ".tmp-2026123100", ""])
def test_unknown_run_is_rejected(runs, run_id):
    with pytest.raises(storage.NotFound):
        storage.load_meta(run_id)


def test_layer_is_read_only_for_known_layer_and_step(runs):
    assert storage.read_layer("2026123000", "wind", 3).startswith(b"\x89PNG")
    for layer, step in (("wind", 6), ("../wind", 3), ("snow", 3)):
        with pytest.raises(storage.NotFound):
            storage.read_layer("2026123000", layer, step)


def test_series_reads_one_cell_and_releases_files(runs):
    meta = storage.load_meta("2026123000")

    series = storage.read_series("2026123000", meta, 1, 2)

    assert series["t2m"].tolist() == pytest.approx([5, 8])
    assert series["u10"].tolist() == pytest.approx([3, 3])
    shutil.rmtree(runs / "2026123000")
