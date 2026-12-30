import json
import logging
import os
from datetime import timedelta

from backend import config
from backend.sources import metar

log = logging.getLogger(__name__)

LATE_REPORTS = timedelta(hours=1)


def file_for(moment):
    return config.OBSERVATIONS_DIR / f"{moment:%Y}" / f"{moment:%m}" / f"{moment:%Y%m%d%H}.json"


def load(moment):
    try:
        text = file_for(moment).read_text(encoding="utf-8")
    except FileNotFoundError:
        return {}
    return {item["station"]: item for item in json.loads(text)}


def save(moment, items):
    target = file_for(moment)
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_suffix(".part")
    partial.write_text(json.dumps(items, ensure_ascii=False), encoding="utf-8")
    os.replace(partial, target)


def collect(moments, now, fetch=metar.observations):
    oldest = now - timedelta(days=config.OBSERVATION_DAYS)
    added = 0
    for moment in sorted(set(moments)):
        if not oldest <= moment <= now - LATE_REPORTS or file_for(moment).exists():
            continue
        try:
            items = fetch(moment)
        except Exception as error:
            log.warning("Нет наблюдений за %s: %s", f"{moment:%d.%m %H:%M}", error)
            return added
        if items:
            save(moment, items)
            added += 1
    return added
