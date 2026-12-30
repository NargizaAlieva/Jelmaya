import argparse
import json
import shutil
from pathlib import Path

import numpy as np

from backend import config, storage

BLOCK = 16


def write_points(run_id, meta, target):
    target.mkdir(parents=True)
    arrays = np.stack(
        [np.load(config.RUNS_DIR / run_id / f"{name}.npy") for name in meta["variables"]]
    ).astype("<i2")
    for top in range(0, meta["grid"]["height"], BLOCK):
        for left in range(0, meta["grid"]["width"], BLOCK):
            block = arrays[:, top : top + BLOCK, left : left + BLOCK]
            (target / f"{top // BLOCK}_{left // BLOCK}.bin").write_bytes(block.tobytes())


def export_latest(target):
    runs = storage.list_runs()
    if not runs:
        raise RuntimeError("Нет прогноза для выгрузки")
    run_id = runs[0]
    meta = storage.load_meta(run_id)
    run_dir = target / run_id
    write_points(run_id, meta, run_dir / "points")
    for layer in meta["layers"]:
        for step in meta["steps"]:
            name = f"{layer}_{step:03d}.png"
            shutil.copyfile(config.RUNS_DIR / run_id / name, run_dir / name)
    runs_text = json.dumps([{"id": run_id, "block": BLOCK, **meta}], ensure_ascii=False)
    (target / "runs.json").write_text(runs_text, encoding="utf-8")
    return run_id


def main():
    parser = argparse.ArgumentParser(description="Выгрузить последний прогноз в файлы")
    parser.add_argument("target", type=Path, help="новая папка для файлов")
    print(export_latest(parser.parse_args().target))


if __name__ == "__main__":
    main()
