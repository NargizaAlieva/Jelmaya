from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from backend import chat, correct, forecast, health, storage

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
    point = forecast.point_forecast(run, lat, lon)
    return correct.apply(point, correct.correction_for(correct.load(), lat, lon))


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2000)


class Place(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class Question(BaseModel):
    text: str = Field(min_length=1, max_length=300)
    history: list[Turn] = Field(default=[], max_length=6)
    place: Place | None = None
    utc_offset: float = Field(default=6, ge=-12, le=14)


@app.exception_handler(chat.ChatError)
def handle_chat_error(request: Request, error: chat.ChatError):
    return JSONResponse(status_code=error.status, content={"detail": str(error)})


@app.get("/api/chat")
def get_chat(response: Response):
    response.headers["Cache-Control"] = "no-cache"
    return {"enabled": chat.settings() is not None}


@app.post("/api/chat")
def post_chat(question: Question, request: Request):
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[-1].strip()
    visitor = forwarded or (request.client.host if request.client else "")
    place = question.place and (question.place.lat, question.place.lon)
    history = [turn.model_dump() for turn in question.history]
    answer = chat.ask(question.text, history, place, question.utc_offset, visitor)
    return {"answer": answer}
