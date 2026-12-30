# Jelmaya

Карта погоды на данных ECMWF: ветер, температура и прогноз в точке.

Желмая в казахских и кыргызских преданиях: быстроногая верблюдица, которая мчится как ветер.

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

## Тесты

```powershell
.venv\Scripts\python -m pytest
```

## Источник данных

Прогнозы: [ECMWF Open Data](https://www.ecmwf.int/en/forecasts/datasets/open-data), лицензия [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Данные обработаны: переведены единицы измерения, значения перекодированы в изображения и массивы. ECMWF не отвечает за эти данные и их обработку.
