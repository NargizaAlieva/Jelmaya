import { locatePoint, readForecast } from "./point-data.js";

const { BASE_URL, MODE } = import.meta.env;
const FROM_FILES = MODE === "pages";
const FILES = `${BASE_URL}data`;

async function request(url, options) {
  let response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new Error("Сервер прогноза не отвечает");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const detail = typeof body.detail === "string" ? body.detail : null;
    throw new Error(detail ?? "Сервер прогноза не отвечает");
  }
  return response;
}

export async function fetchRuns() {
  return (await request(FROM_FILES ? `${FILES}/runs.json` : "/api/runs", { cache: "no-cache" })).json();
}

export async function fetchOutline() {
  return (await request(`${BASE_URL}outline.json`)).json();
}

async function readPointFile(run, lat, lon) {
  const point = locatePoint(run, lat, lon);
  if (!point) throw new Error("Точка находится за пределами карты");
  const response = await request(`${FILES}/${run.id}/points/${point.file}`);
  return readForecast(run, point, await response.arrayBuffer());
}

function layerUrl(run, layer, step) {
  if (FROM_FILES) return `${FILES}/${run}/${layer}_${String(step).padStart(3, "0")}.png`;
  return `/api/layers/${run}/${layer}/${step}.png`;
}

export async function fetchPoint(run, lat, lon) {
  if (FROM_FILES) return readPointFile(run, lat, lon);
  const query = new URLSearchParams({ run: run.id, lat: lat.toFixed(4), lon: lon.toFixed(4) });
  return (await request(`/api/point?${query}`)).json();
}

export async function fetchChatEnabled() {
  if (FROM_FILES) return false;
  return (await (await request("/api/chat")).json()).enabled;
}

export async function sendQuestion(question) {
  const response = await request("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(question),
  });
  return (await response.json()).answer;
}

export function createImageLoader() {
  const cache = new Map();
  return (run, layer, step) => {
    const url = layerUrl(run, layer, step);
    if (!cache.has(url)) {
      const image = request(url)
        .then((response) => response.blob())
        .then((blob) =>
          createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" }),
        );
      image.catch(() => cache.delete(url));
      cache.set(url, image);
    }
    return cache.get(url);
  };
}
