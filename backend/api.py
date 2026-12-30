from typing import Annotated

from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse

from backend import forecast, health, storage

app = FastAPI(title="Jelmaya API")


@app.exception_handler(LookupError)
def handle_not_found(request: Request, error: LookupError):
    if not isinstance(error, (storage.NotFound, forecast.OutsideRegion)):
        raise error
    return JSONResponse(status_code=404, content={"detail": str(error)})


@app.get("/api/runs")
def get_runs(response: Response):
    response.headers["Cache-Control"] = "no-cache"
    return [{"id": run_id, **storage.load_meta(run_id)} for run_id in storage.list_runs()]


@app.get("/api/health")
def get_health(response: Response):
    response.headers["Cache-Control"] = "no-store"
    problem = health.data_problem()
    age = health.data_age_hours()
    if problem:
        response.status_code = 503
    return {"ok": problem is None, "problem": problem, "age_hours": age and round(age, 1)}


@app.get("/api/layers/{run_id}/{layer}/{step}.png")
def get_layer(run_id: str, layer: str, step: int):
    return Response(
        content=storage.read_layer(run_id, layer, step),
        media_type="image/png",
        headers={"Cache-Control": "public, max-age=3600"},
    )


@app.get("/api/point")
def get_point(
    response: Response,
    lat: Annotated[float, Query(ge=-90, le=90)],
    lon: Annotated[float, Query(ge=-180, le=180)],
    run: str | None = None,
):
    response.headers["Cache-Control"] = "no-cache"
    if run is None:
        available = storage.list_runs()
        if not available:
            raise HTTPException(status_code=503, detail="Прогноз ещё не загружен")
        run = available[0]
    return forecast.point_forecast(run, lat, lon)
