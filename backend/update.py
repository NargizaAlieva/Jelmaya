import argparse
import logging
import shutil

from backend import config
from backend.processing import decode, encode
from backend.processing.region import CENTRAL_ASIA, crop
from backend.sources import ecmwf

log = logging.getLogger(__name__)

TEMP_PREFIX = ".tmp-"


def run_id(run):
    return run.strftime("%Y%m%d%H")


def process(grib_path, run_dir, run, steps=config.STEPS, region=CENTRAL_ASIA):
    grid = None
    writer = None
    seen = set()
    pending = {}
    try:
        for global_field in decode.iter_fields(grib_path):
            field = crop(global_field, region)
            if grid is None:
                grid = field.grid
                writer = encode.PointWriter(run_dir, grid, steps)
            if field.grid != grid:
                raise ValueError("Поля лежат на разных сетках")
            writer.write(field)
            seen.add((field.param, field.step))
            for layer, spec in config.LAYERS.items():
                if field.param not in spec["params"]:
                    continue
                parts = pending.setdefault((layer, field.step), {})
                parts[field.param] = field.values
                if len(parts) == len(spec["params"]):
                    arrays = [parts[param] for param in spec["params"]]
                    encode.write_layer(run_dir, layer, field.step, arrays)
                    del pending[(layer, field.step)]
    finally:
        if writer is not None:
            writer.close()

    missing = {(param, step) for param in config.PARAMS for step in steps} - seen
    if missing:
        raise ValueError(f"В файле не хватает полей: {len(missing)}, например {sorted(missing)[:3]}")
    encode.write_meta(run_dir, run, grid, steps)


def remove_temp_dirs(runs_dir):
    for path in runs_dir.glob(f"{TEMP_PREFIX}*"):
        shutil.rmtree(path, ignore_errors=True)


def remove_old_runs(runs_dir, keep):
    runs = sorted(path for path in runs_dir.iterdir() if path.is_dir() and path.name.isdigit())
    for path in runs[:-keep]:
        trash = runs_dir / f"{TEMP_PREFIX}old-{path.name}"
        try:
            path.rename(trash)
        except OSError as error:
            log.warning("Запуск %s занят, удалю в следующий раз: %s", path.name, error)
            continue
        shutil.rmtree(trash, ignore_errors=True)


def update(keep_raw=False):
    run = ecmwf.latest_run()
    final_dir = config.RUNS_DIR / run_id(run)
    if final_dir.exists():
        log.info("Запуск %s уже обработан", run_id(run))
        return final_dir

    grib_path = config.RAW_DIR / f"{run_id(run)}.grib2"
    temp_dir = config.RUNS_DIR / f"{TEMP_PREFIX}{run_id(run)}"
    remove_temp_dirs(config.RUNS_DIR)
    temp_dir.mkdir(parents=True)

    log.info("Скачиваю запуск %s", run_id(run))
    try:
        ecmwf.download(run, grib_path)
        log.info("Обрабатываю %s", grib_path.name)
        process(grib_path, temp_dir, run)
        temp_dir.rename(final_dir)
    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)
        if not keep_raw:
            grib_path.unlink(missing_ok=True)

    remove_old_runs(config.RUNS_DIR, config.KEEP_RUNS)
    log.info("Готово: %s", final_dir)
    return final_dir


def main():
    parser = argparse.ArgumentParser(description="Обновить данные прогноза")
    parser.add_argument("--keep-raw", action="store_true", help="не удалять скачанный GRIB2")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    update(keep_raw=args.keep_raw)


if __name__ == "__main__":
    main()
