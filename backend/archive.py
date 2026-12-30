import json
import os

import numpy as np

from backend import config, storage


def archive_path(run_id):
    return config.ARCHIVE_DIR / run_id[:4] / run_id[4:6] / f"{run_id}.npz"


def save_run(run_id):
    target = archive_path(run_id)
    if target.exists():
        return target
    meta = storage.load_meta(run_id)
    arrays = {
        name: np.load(config.RUNS_DIR / run_id / f"{name}.npy", allow_pickle=False)
        for name in meta["variables"]
    }
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_suffix(".part")
    try:
        with open(partial, "wb") as file:
            np.savez_compressed(file, meta=np.array(json.dumps(meta, ensure_ascii=False)), **arrays)
        os.replace(partial, target)
    finally:
        partial.unlink(missing_ok=True)
    return target


def save_missing():
    return [save_run(run_id) for run_id in storage.list_runs() if not archive_path(run_id).exists()]


def load_meta(run_id):
    return load_run(run_id, ())[0]


def load_run(run_id, names=None):
    with np.load(archive_path(run_id), allow_pickle=False) as data:
        meta = json.loads(str(data["meta"]))
        wanted = meta["variables"] if names is None else names
        return meta, {name: data[name] for name in wanted}
