# Jelmaya

Карта погоды на данных ECMWF: ветер и порывы, температура, осадки, облачность, давление и прогноз в точке.

## Установка

```powershell
python -m venv .venv
```

```powershell
.venv\Scripts\python -m pip install -r requirements-dev.txt
```

## Обновление данных

```powershell
.venv\Scripts\python -m backend.update
```

Чтобы данные обновлялись сами, пока открыто окно:

```powershell
.venv\Scripts\python -m backend.scheduler
```

Каждый прогноз сохраняется в `data/archive/ГГГГ/ММ/` (около 13 МБ, до 20 ГБ в год). Архив не удаляется автоматически. Прочитать запуск: `backend.archive.load_run("2026123006")`, значения нужно умножить на `scale` из метаданных.

## Проверка точности

```powershell
.venv\Scripts\python -m backend.verify
```

Прогнозы из архива за последние 30 дней сравниваются с измерениями аэропортов Средней Азии (METAR). Наблюдения сохраняются в `data/observations/`, отчёт в `data/accuracy.json`. `backend.scheduler` обновляет отчёт сам.

- «Темп.», «Ветер», «Напр.»: средняя ошибка, меньше лучше.
- «Смещение»: плюс значит, что прогноз завышает, минус занижает.
- «Как вчера»: ошибка простого прогноза «будет как в тот же час последних известных суток». Прогноз полезен, если его ошибка меньше.

Сводки METAR округлены до 1 °C. Источник хранит их недолго, поэтому прошлое старше 10 дней не загружается.

## Поправки по станциям

`backend.verify` заодно учит поправки: для каждой станции находит обычную ошибку прогноза температуры и ветра и сохраняет в `data/corrections.json`. Поправка появляется, когда есть сравнения минимум за 14 дней и она уменьшает ошибку на последних днях, которые не участвовали в обучении. В прогнозе точки она действует полностью до 10 км от станции и сходит на нет к 30 км. Карта показывает исходный прогноз ECMWF. В бесплатной демонстрации поправок нет: там не хранится архив.

## Чат

Чат о погоде через [Claude API](https://platform.claude.com/docs) написан, но заблокирован, потому что он платный: `PAID_CHAT_ALLOWED = False` в `backend/config.py`. Пока там `False`, кнопки на сайте нет и запросы к Claude не отправляются, даже если задан ключ.

Чтобы включить его позже, поставьте `True` и передайте серверу API переменные `ANTHROPIC_API_KEY`, `CHAT_MODEL` и `CHAT_DAILY_LIMIT` (вопросов в сутки на всех, обычно 200). Вопросы посетителей и координаты выбранной точки будут отправляться в Anthropic.

## Запуск API

```powershell
.venv\Scripts\python -m uvicorn backend.api:app
```

Список методов: http://127.0.0.1:8000/docs

Прогноз для Бишкека: http://127.0.0.1:8000/api/point?lat=42.87&lon=74.59

## Запуск карты

Нужен Node.js 22.12 или новее. API должен быть запущен в другом окне.

```powershell
npm --prefix frontend install
```

```powershell
npm --prefix frontend run dev
```

Карта: http://localhost:5173

## Тесты

```powershell
.venv\Scripts\python -m pytest
```

```powershell
npm --prefix frontend test
```

## Бесплатная демонстрация

Сайт: https://nargizaalieva.github.io/Jelmaya/

GitHub Actions (`.github/workflows/pages.yml`) четыре раза в день скачивает прогноз, собирает сайт и публикует его на GitHub Pages. Сервера нет, прогноз лежит в готовых файлах. Включить один раз: Settings → Pages → Source: GitHub Actions. Запустить вручную: Actions → Demo site → Run workflow. О сбоях GitHub пишет на почту.

## Сервер

Нужен сервер с Ubuntu, 4 ГБ памяти, 40 ГБ диска и [Docker](https://docs.docker.com/engine/install/ubuntu/). Порты 80 и 443 должны быть открыты.

```bash
git clone https://github.com/NargizaAlieva/Jelmaya.git
cd Jelmaya
cp .env.example .env
nano .env
docker compose up -d --build
```

Настройки в `.env`:

- `SITE_ADDRESS`: домен, например `example.com`. HTTPS включится сам, когда домен указывает на сервер. Значение `:80` открывает сайт по IP-адресу без HTTPS.
- `TELEGRAM_TOKEN`: токен бота от [@BotFather](https://t.me/BotFather).
- `TELEGRAM_CHAT_ID`: номер чата. Напишите боту любое сообщение и возьмите `chat.id` из ответа `https://api.telegram.org/bot<ТОКЕН>/getUpdates`.

Файл `.env` хранит секреты, в git он не попадает. После его изменения снова выполните `docker compose up -d`.

Первый прогноз появится через несколько минут. Полезные команды:

```bash
docker compose logs -f updater
docker compose exec updater python -m backend.notify
docker compose cp updater:/app/data/archive ./archive
git pull && docker compose up -d --build
```

Они показывают журнал обновлений, отправляют проверочное сообщение, копируют архив и устанавливают новую версию.

Сообщения приходят, если обновление не удалось три раза подряд, прогноз старше 20 часов, API не отвечает или на диске меньше 2 ГБ. О полном отключении сервера он сам сообщить не может: для этого подключите внешнюю проверку адреса `/api/health`. Он отвечает кодом 200, когда прогноз свежий, и 503, когда нет.

## Источник данных

Прогнозы: [ECMWF Open Data](https://www.ecmwf.int/en/forecasts/datasets/open-data), лицензия [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Данные обработаны: переведены единицы измерения, значения перекодированы в изображения и массивы. ECMWF не отвечает за эти данные и их обработку.

Наблюдения: METAR, [Aviation Weather Center](https://aviationweather.gov) (NOAA/NWS, США).

Контур стран (`frontend/public/outline.json`): © OpenStreetMap contributors, лицензия [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Обновить контур:

```powershell
npm --prefix frontend run outline
```

Рельеф: [Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). Подложка карты: [OpenFreeMap](https://openfreemap.org).
