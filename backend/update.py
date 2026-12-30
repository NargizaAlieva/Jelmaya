import argparse
import logging
import shutil

from backend import archive, config, lock, storage
from backend.processing import accumulate, decode, encode
from backend.processing.region import CENTRAL_ASIA, crop
from backend.sources import ecmwf

log = logging.getLogger(__name__)

TEMP_PREFIX = ".tmp-"
PARTIAL_SUFFIX = ".part"


def run_id(run):
    return run.strftime("%Y%m%d%H")


class RunWriter:
    def __init__(self, run_dir, grid, steps):
        self.run_dir = run_dir
        self.grid = grid
        self.points = encode.PointWriter(run_dir, grid, steps)
        self.pending = {}

    def write(self, field):
        self.points.write(field)
        for layer, spec in config.LAYERS.items():
            if field.param not in spec["params"]:
                continue
            parts = self.pending.setdefault((layer, field.step), {})
            parts[field.param] = field.values
            if len(parts) == len(spec["params"]):
                arrays = [parts[param] for param in spec["params"]]
                encode.write_layer(self.run_dir, layer, field.step, arrays)
                del self.pending[(layer, field.step)]

    def close(self):
        self.points.close()


def process(grib_path, run_dir, run, steps=config.STEPS, region=CENTRAL_ASIA):
    writer = None
    seen = set()
    totals = {param: [] for param in config.ACCUMULATED}
    try:
        for global_field in decode.iter_fields(grib_path):
            field = crop(global_field, region)
            if writer is None:
                writer = RunWriter(run_dir, field.grid, steps)
            if field.grid != writer.grid:
                raise ValueError("Поля лежат на разных сетках")
            seen.add((field.param, field.step))
            if field.param in totals:
                totals[field.param].append(field)
            else:
                writer.write(field)

        missing = {(param, step) for param in config.PARAMS for step in steps} - seen
        if missing:
            example = sorted(missing)[:3]
            raise ValueError(f"В файле не хватает полей: {len(missing)}, например {example}")
        for fields in totals.values():
            for field in accumulate.split_periods(fields):
                writer.write(field)
    finally:
        if writer is not None:
            writer.close()
    encode.write_meta(run_dir, run, writer.grid, steps)


def remove_temp_dirs(runs_dir):
    for path in runs_dir.glob(f"{TEMP_PREFIX}*"):
        shutil.rmtree(path, ignore_errors=True)


def remove_partial_downloads(raw_dir):
    for path in raw_dir.glob(f"*{PARTIAL_SUFFIX}"):
        path.unlink(missing_ok=True)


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


def is_complete(name):
    return set(config.LAYERS) <= set(storage.load_meta(name)["layers"])


def replace_run(temp_dir, final_dir):
    trash = final_dir.with_name(f"{TEMP_PREFIX}old-{final_dir.name}")
    if final_dir.exists():
        final_dir.rename(trash)
    temp_dir.rename(final_dir)
    shutil.rmtree(trash, ignore_errors=True)


def update(keep_raw=False):
    with lock.exclusive(config.LOCK_FILE):
        publish_latest(keep_raw)
        try:
            archive.save_missing()
        finally:
            remove_old_runs(config.RUNS_DIR, config.KEEP_RUNS)


def publish_latest(keep_raw):
    run = ecmwf.latest_run()
    published = storage.list_runs()
    newer = published and published[0] > run_id(run)
    if newer or (run_id(run) in published and is_complete(run_id(run))):
        log.info("Новых запусков нет, последний: %s", published[0])
        return

    final_dir = config.RUNS_DIR / run_id(run)
    grib_path = config.RAW_DIR / f"{run_id(run)}.grib2"
    partial_path = grib_path.with_name(grib_path.name + PARTIAL_SUFFIX)
    temp_dir = config.RUNS_DIR / f"{TEMP_PREFIX}{run_id(run)}"
    remove_temp_dirs(config.RUNS_DIR)
    remove_partial_downloads(config.RAW_DIR)
    temp_dir.mkdir(parents=True)

    log.info("Скачиваю запуск %s", run_id(run))
    try:
        ecmwf.download(run, partial_path)
        log.info("Обрабатываю %s", grib_path.name)
        process(partial_path, temp_dir, run)
        replace_run(temp_dir, final_dir)
        if keep_raw:
            partial_path.replace(grib_path)
    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)
        partial_path.unlink(missing_ok=True)
    log.info("Готово: %s", final_dir)


def main():
    parser = argparse.ArgumentParser(description="Обновить данные прогноза")
    parser.add_argument("--keep-raw", action="store_true", help="не удалять скачанный GRIB2")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    update(keep_raw=args.keep_raw)


if __name__ == "__main__":
    main()
