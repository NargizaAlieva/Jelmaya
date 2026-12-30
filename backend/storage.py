import json
import re

import numpy as np

from backend import config

RUN_ID = re.compile(r"[0-9]{10}")


class NotFound(LookupError):
    pass


def list_runs():
    if not config.RUNS_DIR.exists():
        return []
    names = [
        path.name
        for path in config.RUNS_DIR.iterdir()
        if RUN_ID.fullmatch(path.name) and (path / "meta.json").exists()
    ]
    return sorted(names, reverse=True)


def load_meta(run_id):
    if not RUN_ID.fullmatch(run_id):
        raise NotFound(f"Запуск {run_id} не найден")
    try:
        text = (config.RUNS_DIR / run_id / "meta.json").read_text(encoding="utf-8")
    except FileNotFoundError:
        raise NotFound(f"Запуск {run_id} не найден") from None
    return json.loads(text)


def read_layer(run_id, layer, step):
    meta = load_meta(run_id)
    if layer not in meta["layers"] or step not in meta["steps"]:
        raise NotFound(f"Слой {layer} на шаг {step} не найден")
    try:
        return (config.RUNS_DIR / run_id / f"{layer}_{step:03d}.png").read_bytes()
    except FileNotFoundError:
        raise NotFound(f"Слой {layer} на шаг {step} не найден") from None


def read_series(run_id, meta, row, col):
    series = {}
    for name, spec in meta["variables"].items():
        try:
            array = np.load(config.RUNS_DIR / run_id / f"{name}.npy", mmap_mode="r")
        except FileNotFoundError:
            raise NotFound(f"Запуск {run_id} не найден") from None
        series[name] = np.array(array[row, col], dtype=float) * spec["scale"]
        del array
    return series
