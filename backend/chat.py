import logging
import os
import threading
import time
from collections import OrderedDict, deque
from datetime import datetime, timedelta, timezone
from functools import lru_cache

import anthropic

from backend import config, correct, forecast, storage
from backend.cities import CITIES

log = logging.getLogger("uvicorn.error")

MAX_TOKENS = 2000
TIMEOUT = 40
PARALLEL = 4
HOUR = 3600
DAY = 24 * HOUR
QUESTIONS_PER_HOUR = 15
MAX_VISITORS = 10000

INSTRUCTIONS = """Ты помощник сайта погоды Jelmaya. Отвечай на вопросы о погоде в Средней Азии.

Правила:
- Бери погоду только из прогноза ниже и из данных выбранной точки. Не придумывай числа.
- Если города или срока в данных нет, скажи об этом и предложи нажать на нужное место на карте.
- Отвечай на языке вопроса, обычным текстом без разметки, в 1–4 предложениях.
- Можно советовать, как одеться и планировать день. Об опасной погоде предупреждай прямо, но не обещай безопасность в горах и на дорогах: советуй проверить официальные предупреждения.
- На вопросы не о погоде отвечай одним предложением, что помогаешь только с погодой.

Прогноз по срокам: местное время, температура °C, ветер м/с, порывы м/с, осадки мм за 3 часа, облачность %.
"""


class ChatError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


class Limits:
    def __init__(self, clock=time.monotonic):
        self.clock = clock
        self.lock = threading.Lock()
        self.today = deque()
        self.visitors = OrderedDict()

    def take(self, visitor, per_day):
        now = self.clock()
        with self.lock:
            while self.today and now - self.today[0] >= DAY:
                self.today.popleft()
            asked = self.visitors.pop(visitor, deque())
            while asked and now - asked[0] >= HOUR:
                asked.popleft()
            self.visitors[visitor] = asked
            while len(self.visitors) > MAX_VISITORS:
                self.visitors.popitem(last=False)
            if len(asked) >= QUESTIONS_PER_HOUR:
                raise ChatError(429, "Слишком много вопросов. Попробуйте через час")
            if len(self.today) >= per_day:
                raise ChatError(429, "Чат на сегодня исчерпал лимит. Попробуйте завтра")
            asked.append(now)
            self.today.append(now)


limits = Limits()
slots = threading.BoundedSemaphore(PARALLEL)


def settings():
    if not config.PAID_CHAT_ALLOWED:
        return None
    key = os.environ.get("ANTHROPIC_API_KEY")
    model = os.environ.get("CHAT_MODEL")
    return (key, model) if key and model else None


def daily_limit():
    return int(os.environ.get("CHAT_DAILY_LIMIT") or 200)


@lru_cache(maxsize=1)
def make_client(key):
    return anthropic.Anthropic(api_key=key, timeout=TIMEOUT, max_retries=1)


def describe(point, offset):
    zone = timezone(timedelta(hours=offset))
    lines = []
    for hour in point["hours"]:
        moment = datetime.strptime(hour["time"], "%Y-%m-%dT%H:%MZ").replace(tzinfo=timezone.utc)
        values = [
            hour["temperature"],
            hour["wind_speed"],
            hour.get("wind_gust", "-"),
            hour.get("precipitation", "-"),
            hour.get("cloud_cover", "-"),
        ]
        lines.append(f"{moment.astimezone(zone):%d.%m %H:%M} " + " ".join(map(str, values)))
    return "\n".join(lines)


def corrected_point(run_id, lat, lon):
    point = forecast.point_forecast(run_id, lat, lon)
    return correct.apply(point, correct.correction_for(correct.load(), lat, lon))


@lru_cache(maxsize=2)
def city_forecasts(run_id):
    parts = []
    for name, lat, lon, offset in CITIES:
        try:
            point = corrected_point(run_id, lat, lon)
        except forecast.OutsideRegion:
            continue
        parts.append(f"{name}\n{describe(point, offset)}")
    return "\n\n".join(parts)


def build_messages(question, history, run_id, place, offset, now):
    local = now.astimezone(timezone(timedelta(hours=offset)))
    context = [f"Сейчас у посетителя {local:%d.%m.%Y %H:%M}."]
    if place is not None:
        point = corrected_point(run_id, *place)
        context.append(
            f"Выбранная точка {place[0]:.2f}, {place[1]:.2f}:\n{describe(point, offset)}"
        )
    text = "\n".join(context) + f"\n\nВопрос: {question}"
    return [*history, {"role": "user", "content": text}]


def ask(question, history, place, offset, visitor, now=None):
    configured = settings()
    if configured is None:
        raise ChatError(503, "Чат не настроен")
    runs = storage.list_runs()
    if not runs:
        raise ChatError(503, "Прогноз ещё не загружен")
    key, model = configured
    now = now or datetime.now(timezone.utc)
    messages = build_messages(question, history, runs[0], place, offset, now)
    system = [
        {
            "type": "text",
            "text": f"{INSTRUCTIONS}\n{city_forecasts(runs[0])}",
            "cache_control": {"type": "ephemeral"},
        }
    ]
    if not slots.acquire(blocking=False):
        raise ChatError(503, "Чат сейчас занят. Попробуйте через минуту")
    try:
        limits.take(visitor, daily_limit())
        response = make_client(key).messages.create(
            model=model,
            max_tokens=MAX_TOKENS,
            system=system,
            messages=messages,
            output_config={"effort": "low"},
        )
    except (anthropic.AuthenticationError, anthropic.PermissionDeniedError) as error:
        log.error("Ключ чата не принят: %s", error.status_code)
        raise ChatError(503, "Чат временно недоступен") from None
    except anthropic.RateLimitError:
        log.warning("Чат упёрся в лимит запросов Claude API")
        raise ChatError(503, "Чат сейчас занят. Попробуйте через минуту") from None
    except anthropic.APIStatusError as error:
        log.error("Ошибка Claude API %s: %s", error.status_code, error.message)
        raise ChatError(503, "Чат временно недоступен") from None
    except anthropic.APIConnectionError as error:
        log.error("Нет связи с Claude API: %s", type(error).__name__)
        raise ChatError(503, "Чат временно недоступен") from None
    finally:
        slots.release()

    usage = response.usage
    log.info(
        "Чат: вход %s, из кэша %s, в кэш %s, выход %s",
        usage.input_tokens,
        usage.cache_read_input_tokens,
        usage.cache_creation_input_tokens,
        usage.output_tokens,
    )
    if response.stop_reason == "refusal":
        return "На этот вопрос я ответить не могу. Спросите о погоде."
    answer = "".join(block.text for block in response.content if block.type == "text").strip()
    if not answer:
        raise ChatError(503, "Не удалось получить ответ. Спросите иначе")
    return answer
