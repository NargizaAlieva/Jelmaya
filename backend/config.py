from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
RAW_DIR = DATA_DIR / "raw"
RUNS_DIR = DATA_DIR / "runs"

MODEL = "ifs"
RESOLUTION = "0p25"
SOURCES = ("ecmwf", "aws", "azure", "google")

PARAMS = ("10u", "10v", "2t")
STEPS = tuple(range(0, 73, 3))

KEEP_RUNS = 2

VARIABLES = {
    "10u": {"name": "u10", "units": "m/s", "offset": 0.0, "scale": 0.01},
    "10v": {"name": "v10", "units": "m/s", "offset": 0.0, "scale": 0.01},
    "2t": {"name": "t2m", "units": "°C", "offset": -273.15, "scale": 0.01},
}

LAYERS = {
    "wind": {"params": ("10u", "10v"), "min": -64.0, "max": 63.5},
    "temperature": {"params": ("2t",), "min": -90.0, "max": 65.0},
}
