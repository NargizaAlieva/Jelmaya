import logging
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

from backend import config, health, notify, verify

log = logging.getLogger(__name__)

CHECK_EVERY = 15 * 60
MAX_DELAY = 2 * 3600
UPDATE_TIMEOUT = 3600
FAILURES_BEFORE_NOTICE = 3
REMIND_EVERY = 24 * 3600
PROGRESS_BAR = "%|"


def run_update():
    command = [sys.executable, "-m", "backend.update"]
    environment = {**os.environ, "PYTHONIOENCODING": "utf-8"}
    try:
        result = subprocess.run(
            command,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            env=environment,
            timeout=UPDATE_TIMEOUT,
        )
    except subprocess.TimeoutExpired:
        return f"обновление не закончилось за {UPDATE_TIMEOUT // 60} мин"
    lines = [line for line in result.stderr.splitlines() if line and PROGRESS_BAR not in line]
    print(*lines, sep="\n", file=sys.stderr, flush=True)
    if result.returncode == 0:
        return None
    return lines[-1] if lines else f"код завершения {result.returncode}"


def api_problem():
    url = os.environ.get("API_HEALTH_URL")
    if not url:
        return None
    try:
        with urllib.request.urlopen(url, timeout=20):
            return None
    except urllib.error.HTTPError as error:
        return None if error.code == 503 else f"API отвечает с ошибкой {error.code}"
    except Exception:
        return "API не отвечает"


def check_accuracy():
    try:
        verify.refresh()
    except Exception as error:
        log.warning("Точность не проверена: %s", error)


def next_delay(failures):
    return min(CHECK_EVERY * 2 ** max(0, failures - 1), MAX_DELAY)


def find_problems(failures, error):
    found = {"disk": health.disk_problem(), "api": api_problem()}
    if failures >= FAILURES_BEFORE_NOTICE:
        found["update"] = f"Обновление не удалось {failures} раз подряд: {error}"
    if failures == 0 or failures >= FAILURES_BEFORE_NOTICE:
        found["data"] = health.data_problem()
    return {name: text for name, text in found.items() if text}


class Reporter:
    def __init__(self, send=notify.send):
        self.send = send
        self.reported = frozenset()
        self.sent_at = None

    def report(self, problems, now):
        names = frozenset(problems)
        if not names:
            if self.reported and self.send("всё снова работает"):
                self.reported = names
            return
        reminder = self.reported and now - self.sent_at >= REMIND_EVERY
        if names <= self.reported and not reminder:
            return
        if self.send("\n".join(problems.values())):
            self.reported = names
            self.sent_at = now


def run_forever():
    reporter = Reporter()
    failures = 0
    while True:
        error = run_update()
        failures = failures + 1 if error else 0
        if error:
            log.error("Обновление не удалось (%s подряд): %s", failures, error)
        reporter.report(find_problems(failures, error), time.monotonic())
        check_accuracy()
        time.sleep(next_delay(failures))


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    config.DATA_DIR.mkdir(parents=True, exist_ok=True)
    run_forever()


if __name__ == "__main__":
    main()
