# Jelmaya

Карта погоды на данных ECMWF: ветер, температура и прогноз в точке.

## Установка

```powershell
python -m venv .venv
```

```powershell
.venv\Scripts\python -m pip install -r requirements.txt
```

## Обновление данных

```powershell
.venv\Scripts\python -m backend.update
```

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

## Источник данных

Прогнозы: [ECMWF Open Data](https://www.ecmwf.int/en/forecasts/datasets/open-data), лицензия [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Данные обработаны: переведены единицы измерения, значения перекодированы в изображения и массивы. ECMWF не отвечает за эти данные и их обработку.

Контур стран (`frontend/public/outline.json`): © OpenStreetMap contributors, лицензия [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Обновить контур:

```powershell
npm --prefix frontend run outline
```

Рельеф: [Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). Подложка карты: [OpenFreeMap](https://openfreemap.org).
