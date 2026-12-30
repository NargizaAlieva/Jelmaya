import json
import logging
import math
from datetime import datetime, timedelta, timezone

import numpy as np

from backend import archive, config, correct, observations
from backend.forecast import OutsideRegion, nearest_cell, wind

log = logging.getLogger(__name__)

DAY = timedelta(days=1)
MIN_WIND_FOR_DIRECTION = 3
VARIABLES = ("t2m", "u10", "v10")


def run_time(run_id):
    return datetime.strptime(run_id, "%Y%m%d%H").replace(tzinfo=timezone.utc)


def recent_runs(now):
    oldest = now - timedelta(days=config.VERIFY_DAYS)
    names = [path.stem for path in config.ARCHIVE_DIR.glob("*/*/*.npz")]
    return [run_id for run_id in sorted(names) if oldest <= run_time(run_id) <= now]


def lead_day(step):
    return math.ceil(step / 24)


def past_steps(run_id, meta, now):
    start = run_time(run_id)
    for index, step in enumerate(meta["steps"]):
        valid = start + timedelta(hours=step)
        if step > 0 and valid <= now:
            yield index, step, valid


def needed_moments(runs, now):
    moments = set()
    for run_id in runs:
        meta = archive.load_meta(run_id)
        for _, step, valid in past_steps(run_id, meta, now):
            moments.update((valid, valid - lead_day(step) * DAY))
    return moments


def direction_error(forecast, observed):
    return abs((forecast - observed + 180) % 360 - 180)


def difference(first, second):
    return None if first is None or second is None else first - second


def compare(run_id, now):
    meta, arrays = archive.load_run(run_id, VARIABLES)
    scale = {name: meta["variables"][name]["scale"] for name in VARIABLES}
    pairs = []
    for index, step, valid in past_steps(run_id, meta, now):
        earlier = observations.load(valid - lead_day(step) * DAY)
        for station, seen in observations.load(valid).items():
            try:
                row, col = nearest_cell(meta["grid"], seen["lat"], seen["lon"])
            except OutsideRegion:
                continue
            temperature, u, v = (
                float(arrays[name][row, col, index]) * scale[name] for name in VARIABLES
            )
            speed, direction = wind(u, v)
            before = earlier.get(station, {})
            pair = {
                "station": station,
                "name": seen["name"],
                "lat": seen["lat"],
                "lon": seen["lon"],
                "date": f"{valid:%Y-%m-%d}",
                "day": lead_day(step),
                "temperature": difference(temperature, seen["temperature"]),
                "temperature_naive": difference(before.get("temperature"), seen["temperature"]),
                "wind": difference(speed, seen["wind_speed"]),
                "wind_naive": difference(before.get("wind_speed"), seen["wind_speed"]),
                "direction": None,
            }
            strong = (seen["wind_speed"] or 0) >= MIN_WIND_FOR_DIRECTION
            if strong and direction is not None and seen["wind_direction"] is not None:
                pair["direction"] = direction_error(direction, seen["wind_direction"])
            pairs.append(pair)
    return pairs


def summary(pairs, name):
    naive = f"{name}_naive"
    both = [pair for pair in pairs if pair[name] is not None and pair.get(naive, 0) is not None]
    if not both:
        return None
    errors = np.array([pair[name] for pair in both])
    result = {
        "count": len(both),
        "error": round(float(np.abs(errors).mean()), 2),
        "bias": round(float(errors.mean()), 2),
    }
    if naive in both[0]:
        result["naive_error"] = round(float(np.mean([abs(pair[naive]) for pair in both])), 2)
    return result


def group(pairs, key):
    groups = {}
    for pair in pairs:
        groups.setdefault(pair[key], []).append(pair)
    return dict(sorted(groups.items()))


def build_report(runs, now, pairs):
    names = ("temperature", "wind", "direction")
    return {
        "created": now.strftime("%Y-%m-%dT%H:%MZ"),
        "runs": len(runs),
        "first_run": runs[0] if runs else None,
        "last_run": runs[-1] if runs else None,
        "pairs": len(pairs),
        "days": {
            str(day): {name: summary(items, name) for name in names}
            for day, items in group(pairs, "day").items()
        },
        "stations": {
            station: {
                "name": items[0]["name"],
                **{name: summary(items, name) for name in names},
            }
            for station, items in group(pairs, "station").items()
        },
        "attribution": "Observations: METAR, NOAA/NWS Aviation Weather Center",
    }


def refresh(now=None):
    now = now or datetime.now(timezone.utc)
    runs = recent_runs(now)
    added = observations.collect(needed_moments(runs, now), now)
    if added == 0 and config.ACCURACY_FILE.exists():
        return json.loads(config.ACCURACY_FILE.read_text(encoding="utf-8"))
    pairs = [pair for run_id in runs for pair in compare(run_id, now)]
    learned = correct.train(pairs)
    correct.save(learned)
    report = build_report(runs, now, pairs)
    report["corrections"] = learned
    config.ACCURACY_FILE.write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return report


def cell(item, key, signed=False):
    if item is None or key not in item:
        return "–"
    return f"{item[key]:+.1f}" if signed else f"{item[key]:.1f}"


def table(rows):
    widths = [max(len(row[i]) for row in rows) for i in range(len(rows[0]))]
    return "\n".join(
        "  ".join(value.ljust(width) for value, width in zip(row, widths)).rstrip() for row in rows
    )


def format_corrections(learned):
    if not learned:
        return (
            f"Поправок пока нет: нужны сравнения минимум за {correct.MIN_DAYS} дней, "
            "на которых поправка действительно уменьшает ошибку"
        )
    rows = [("Поправки", "Темп. до", "после", "Ветер до", "после")]
    for item in learned.values():
        temperature, speed = item.get("temperature"), item.get("wind")
        rows.append(
            (
                item["name"],
                cell(temperature, "error_before"),
                cell(temperature, "error_after"),
                cell(speed, "error_before"),
                cell(speed, "error_after"),
            )
        )
    return table(rows)


def format_report(report):
    if not report["pairs"]:
        return "Сравнивать пока нечего: нужен прогноз в архиве, срок которого уже наступил"
    lines = [
        f"Запусков: {report['runs']}, станций: {len(report['stations'])}, "
        f"сравнений: {report['pairs']}",
        "",
    ]
    rows = [
        ("День", "Темп. °C", "смещение", "как вчера", "Ветер м/с", "смещение", "как вчера", "Напр. °")
    ]
    for day, items in report["days"].items():
        temperature, speed, direction = items["temperature"], items["wind"], items["direction"]
        rows.append(
            (
                day,
                cell(temperature, "error"),
                cell(temperature, "bias", signed=True),
                cell(temperature, "naive_error"),
                cell(speed, "error"),
                cell(speed, "bias", signed=True),
                cell(speed, "naive_error"),
                cell(direction, "error"),
            )
        )
    lines += [table(rows), "", "Станции, от худшей температуры к лучшей:"]
    stations = [item for item in report["stations"].values() if item["temperature"]]
    stations.sort(key=lambda item: -item["temperature"]["error"])
    rows = [("Станция", "Темп. °C", "смещение", "Ветер м/с", "смещение")]
    for item in stations:
        rows.append(
            (
                item["name"],
                cell(item["temperature"], "error"),
                cell(item["temperature"], "bias", signed=True),
                cell(item["wind"], "error"),
                cell(item["wind"], "bias", signed=True),
            )
        )
    lines.append(table(rows))
    lines += ["", format_corrections(report.get("corrections"))]
    return "\n".join(lines)


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    config.DATA_DIR.mkdir(parents=True, exist_ok=True)
    print(format_report(refresh()))


if __name__ == "__main__":
    main()
