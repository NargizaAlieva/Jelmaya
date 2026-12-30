import shutil
from datetime import datetime, timezone

from backend import config, storage


def current_time():
    return datetime.now(timezone.utc)


def data_age_hours(now=None):
    runs = storage.list_runs()
    if not runs:
        return None
    started = datetime.strptime(runs[0], "%Y%m%d%H").replace(tzinfo=timezone.utc)
    return ((now or current_time()) - started).total_seconds() / 3600


def data_problem(now=None):
    age = data_age_hours(now)
    if age is None:
        return "Прогноз ещё не загружен"
    if age > config.STALE_HOURS:
        return f"Прогноз устарел: последнему запуску {age:.0f} ч"
    return None


def disk_problem():
    free = shutil.disk_usage(config.DATA_DIR).free / 1e9
    if free < config.MIN_FREE_GB:
        return f"На диске осталось мало места: {free:.1f} ГБ"
    return None
