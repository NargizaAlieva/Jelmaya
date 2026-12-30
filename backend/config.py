from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
RAW_DIR = DATA_DIR / "raw"
RUNS_DIR = DATA_DIR / "runs"
ARCHIVE_DIR = DATA_DIR / "archive"
OBSERVATIONS_DIR = DATA_DIR / "observations"
ACCURACY_FILE = DATA_DIR / "accuracy.json"
CORRECTIONS_FILE = DATA_DIR / "corrections.json"
PAID_CHAT_ALLOWED = False
LOCK_FILE = DATA_DIR / "update.lock"

MODEL = "ifs"
RESOLUTION = "0p1"
SOURCES = ("ecmwf", "aws", "azure", "google")

PARAMS = ("10u", "10v", "2t", "10fg", "tp", "tcc", "msl")
STEPS = tuple(range(3, 73, 3))

KEEP_RUNS = 2
STALE_HOURS = 20
MIN_FREE_GB = 2
OBSERVATION_DAYS = 10
VERIFY_DAYS = 30

VARIABLES = {
    "10u": {"name": "u10", "units": "m/s", "factor": 1.0, "offset": 0.0, "scale": 0.01},
    "10v": {"name": "v10", "units": "m/s", "factor": 1.0, "offset": 0.0, "scale": 0.01},
    "2t": {"name": "t2m", "units": "°C", "factor": 1.0, "offset": -273.15, "scale": 0.01},
    "10fg": {"name": "gust", "units": "m/s", "factor": 1.0, "offset": 0.0, "scale": 0.1},
    "tp": {"name": "precipitation", "units": "mm", "factor": 1000.0, "offset": 0.0, "scale": 0.1},
    "tcc": {"name": "cloud", "units": "%", "factor": 100.0, "offset": 0.0, "scale": 1.0},
    "msl": {"name": "pressure", "units": "hPa", "factor": 0.01, "offset": 0.0, "scale": 0.1},
}

ACCUMULATED = ("tp",)
MIN_PRECIPITATION = 0.1

LAYERS = {
    "wind": {"params": ("10u", "10v"), "min": -64.0, "max": 63.5},
    "gust": {"params": ("10fg",), "min": 0.0, "max": 63.75},
    "temperature": {"params": ("2t",), "min": -90.0, "max": 65.0},
    "precipitation": {"params": ("tp",), "min": 0.0, "max": 25.5},
    "cloud": {"params": ("tcc",), "min": 0.0, "max": 100.0},
    "pressure": {"params": ("msl",), "min": 950.0, "max": 1077.5},
}
