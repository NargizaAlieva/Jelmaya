import json
from dataclasses import asdict

import numpy as np
from PIL import Image

from backend import config


def quantize(values, low, high):
    scaled = (np.clip(values, low, high) - low) / (high - low) * 255
    return np.rint(scaled).astype(np.uint8)


def pack(values, scale):
    packed = np.rint(values / scale)
    limits = np.iinfo(np.int16)
    if packed.min() < limits.min or packed.max() > limits.max:
        raise ValueError(f"Значения не помещаются в int16 при масштабе {scale}")
    return packed.astype(np.int16)


def layer_path(run_dir, layer, step):
    return run_dir / f"{layer}_{step:03d}.png"


def write_layer(run_dir, layer, step, arrays):
    spec = config.LAYERS[layer]
    channels = [quantize(values, spec["min"], spec["max"]) for values in arrays]
    if len(channels) == 1:
        image = Image.fromarray(channels[0])
    else:
        channels.append(np.zeros_like(channels[0]))
        image = Image.fromarray(np.dstack(channels))
    image.save(layer_path(run_dir, layer, step))


class PointWriter:
    def __init__(self, run_dir, grid, steps):
        self.steps = list(steps)
        shape = (grid.height, grid.width, len(self.steps))
        self.arrays = {
            param: np.lib.format.open_memmap(
                run_dir / f"{spec['name']}.npy", mode="w+", dtype=np.int16, shape=shape
            )
            for param, spec in config.VARIABLES.items()
        }

    def write(self, field):
        packed = pack(field.values, config.VARIABLES[field.param]["scale"])
        self.arrays[field.param][:, :, self.steps.index(field.step)] = packed

    def close(self):
        for array in self.arrays.values():
            array.flush()
        self.arrays.clear()


def write_meta(run_dir, run, grid, steps):
    meta = {
        "run": run.strftime("%Y-%m-%dT%H:00Z"),
        "steps": list(steps),
        "grid": asdict(grid),
        "layers": {
            name: {"min": spec["min"], "max": spec["max"]}
            for name, spec in config.LAYERS.items()
        },
        "variables": {
            spec["name"]: {"units": spec["units"], "scale": spec["scale"]}
            for spec in config.VARIABLES.values()
        },
        "attribution": "ECMWF Open Data, CC BY 4.0",
    }
    text = json.dumps(meta, ensure_ascii=False, indent=2)
    (run_dir / "meta.json").write_text(text, encoding="utf-8")
