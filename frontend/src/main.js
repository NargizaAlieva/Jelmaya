import {
  AttributionControl,
  Map as MapView,
  Marker,
  NavigationControl,
  setWorkerUrl,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";

import "./style.css";
import {
  createImageLoader,
  fetchChatEnabled,
  fetchOutline,
  fetchPoint,
  fetchRuns,
  sendQuestion,
} from "./api.js";
import { layerAboveWeather, loadBasemap } from "./basemap.js";
import { ChatWindow } from "./chat-window.js";
import { isInside } from "./geo.js";
import { PALETTES, cssGradient, paletteRange } from "./palettes.js";
import { ParticleCanvas } from "./particle-canvas.js";
import { PointPanel } from "./point-panel.js";
import { formatMoment, isStale, nearestStepIndex, stepDate, utcOffset } from "./time.js";
import { WeatherLayer } from "./weather-layer.js";
import { windFieldFrom } from "./wind-field.js";

const FRAME_DELAY = 700;
const MIN_FREE_HEIGHT = 160;
const REFRESH_EVERY = 10 * 60 * 1000;
const REGION = [46.49, 35.13, 87.32, 55.44];
const ZOOM_LIMITS = { minZoom: 2, maxZoom: 12 };
const VIEW_LIMITS = [[20, 5], [114, 74]];

const find = (id) => document.getElementById(id);
const notice = find("notice");
const slider = find("step");
const playButton = find("play");
const animateButton = find("animate");
const layerButtons = [...document.querySelectorAll("[data-layer]")];

let loadImage = createImageLoader();
const panel = new PointPanel(find("point"));
const marker = new Marker({ color: "#1b2430" });
const state = {
  run: null,
  outline: null,
  weather: null,
  particles: null,
  layer: "wind",
  index: 0,
  frameRequest: 0,
  checkedAt: 0,
  pointRequest: 0,
  playback: 0,
  playing: false,
  point: null,
};

function showNotice(message) {
  notice.textContent = message;
  notice.hidden = false;
}

function useRun(run, moment) {
  state.run = run;
  for (const button of layerButtons) button.disabled = !(button.dataset.layer in run.layers);
  state.index = nearestStepIndex(run.run, run.steps, moment);
  slider.max = run.steps.length - 1;
  const now = new Date();
  find("run").textContent =
    `Прогноз от ${formatMoment(new Date(run.run))}, время местное (${utcOffset(now)})`;
  if (isStale(run.run, now)) showNotice("Прогноз устарел: новые данные давно не загружались");
  else notice.hidden = basemap.available;
}

async function refreshRun() {
  if (document.hidden || Date.now() - state.checkedAt < REFRESH_EVERY) return;
  state.checkedAt = Date.now();
  const [latest] = await fetchRuns().catch(() => []);
  if (!latest || latest.id === state.run.id) return;
  useRun(latest, stepDate(state.run.run, currentStep()));
  loadImage = createImageLoader();
  await showFrame();
  if (state.point) openPoint(state.point);
}

function currentStep() {
  return state.run.steps[state.index];
}

function renderLegend() {
  const palette = PALETTES[state.layer];
  const [low, high] = paletteRange(palette);
  const bar = document.createElement("div");
  bar.className = "bar";
  bar.style.background = cssGradient(palette);
  const ticks = document.createElement("div");
  ticks.className = "ticks";
  for (const value of palette.ticks) {
    if (value === high) continue;
    const tick = document.createElement("span");
    tick.textContent = value;
    tick.style.left = `${((value - low) / (high - low)) * 100}%`;
    ticks.append(tick);
  }
  const unit = document.createElement("span");
  unit.className = "unit";
  unit.textContent = palette.unit;
  ticks.append(unit);
  find("legend").replaceChildren(bar, ticks);
}

function renderControls() {
  const text = formatMoment(stepDate(state.run.run, currentStep()));
  find("moment").textContent = text;
  slider.value = state.index;
  slider.setAttribute("aria-valuetext", text);
  for (const button of layerButtons) {
    button.setAttribute("aria-pressed", String(button.dataset.layer === state.layer));
  }
  panel.highlight(currentStep());
}

async function showFrame() {
  const request = (state.frameRequest += 1);
  const { run, layer } = state;
  renderControls();
  try {
    const step = currentStep();
    const [image, wind] = await Promise.all([
      loadImage(run.id, layer, step),
      loadImage(run.id, "wind", step),
    ]);
    if (request !== state.frameRequest) return;
    state.weather.show({
      image,
      grid: run.grid,
      palette: PALETTES[layer],
      values: run.layers[layer],
      vector: layer === "wind",
    });
    state.particles.show(windFieldFrom(wind, run.grid, run.layers.wind), PALETTES[layer].trails);
  } catch (error) {
    if (request !== state.frameRequest) return;
    stop();
    showNotice(error.message);
  }
}

function stop() {
  state.playing = false;
  playButton.textContent = "Пуск";
}

async function play() {
  const playback = (state.playback += 1);
  state.playing = true;
  playButton.textContent = "Пауза";
  while (state.playing && playback === state.playback) {
    state.index = (state.index + 1) % state.run.steps.length;
    await Promise.all([
      showFrame(),
      new Promise((resolve) => {
        setTimeout(resolve, FRAME_DELAY);
      }),
    ]);
  }
}

async function openPoint({ lng, lat }) {
  state.point = { lng, lat };
  const request = (state.pointRequest += 1);
  marker.setLngLat([lng, lat]).addTo(map);
  panel.open(lat, lng);
  if (!isInside(state.outline, lng, lat)) {
    panel.showError("Прогноз доступен только для стран Средней Азии");
    return;
  }
  try {
    const forecast = await fetchPoint(state.run, lat, lng);
    if (request === state.pointRequest) panel.showForecast(forecast, state.run.run, currentStep());
  } catch (error) {
    if (request === state.pointRequest) panel.showError(error.message);
  }
}

function closePoint() {
  state.point = null;
  state.pointRequest += 1;
  marker.remove();
  panel.close();
}

function setAnimation(enabled) {
  animateButton.setAttribute("aria-pressed", String(enabled));
  if (enabled) state.particles.start();
  else state.particles.stop();
}

function connectControls() {
  slider.disabled = false;
  playButton.disabled = false;
  animateButton.disabled = false;
  animateButton.addEventListener("click", () => {
    setAnimation(animateButton.getAttribute("aria-pressed") !== "true");
  });
  slider.addEventListener("input", () => {
    stop();
    state.index = Number(slider.value);
    showFrame();
  });
  playButton.addEventListener("click", () => (state.playing ? stop() : play()));
  for (const button of layerButtons) {
    button.addEventListener("click", () => {
      state.layer = button.dataset.layer;
      renderLegend();
      showFrame();
    });
  }
  map.on("click", (event) => openPoint(event.lngLat));
}

async function connectChat() {
  if (!(await fetchChatEnabled().catch(() => false))) return;
  const place = () => state.point && { lat: state.point.lat, lon: state.point.lng };
  const chat = new ChatWindow(find("chat"), { send: sendQuestion, place });
  find("open-chat").hidden = false;
  find("open-chat").addEventListener("click", () => chat.open());
}

function freeArea() {
  const margin = 24;
  const top = document.querySelector("header").offsetHeight + margin;
  const bottom = document.querySelector("footer").offsetHeight + 2 * margin;
  if (window.innerHeight - top - bottom < MIN_FREE_HEIGHT) return 0;
  return { top, bottom, left: margin, right: margin };
}

function trackHeight(name) {
  const node = document.querySelector(name);
  new ResizeObserver(() => {
    document.documentElement.style.setProperty(`--${name}-height`, `${node.offsetHeight + 16}px`);
  }).observe(node);
}

setWorkerUrl(workerUrl);
playButton.disabled = true;
animateButton.disabled = true;
layerButtons.forEach((button) => {
  button.disabled = true;
});
find("year").textContent = new Date().getFullYear();
find("open-about").addEventListener("click", () => find("about").showModal());
find("close-point").addEventListener("click", closePoint);
trackHeight("header");
trackHeight("footer");
renderLegend();

const basemap = await loadBasemap();
if (!basemap.available) showNotice("Подложка карты недоступна, показаны только данные прогноза");

const map = new MapView({
  container: "map",
  style: basemap.style,
  ...ZOOM_LIMITS,
  bounds: REGION,
  fitBoundsOptions: { padding: freeArea() },
  maxBounds: VIEW_LIMITS,
  dragRotate: false,
  pitchWithRotate: false,
  renderWorldCopies: false,
  attributionControl: false,
});
map.touchZoomRotate.disableRotation();
map.addControl(new AttributionControl({ compact: false }), "bottom-right");
map.addControl(new NavigationControl({ showCompass: false }), "bottom-left");

try {
  const [runs, outline] = await Promise.all([fetchRuns(), fetchOutline(), map.once("load")]);
  if (runs.length === 0) {
    showNotice("Прогноз ещё не загружен");
  } else {
    useRun(runs[0], new Date());
    state.checkedAt = Date.now();
    state.outline = outline;
    state.weather = new WeatherLayer("weather", outline);
    map.addLayer(state.weather, layerAboveWeather(map));
    state.particles = new ParticleCanvas(map, outline);
    connectControls();
    connectChat();
    setAnimation(!matchMedia("(prefers-reduced-motion: reduce)").matches);
    await showFrame();
    setInterval(refreshRun, REFRESH_EVERY / 10);
    document.addEventListener("visibilitychange", refreshRun);
  }
} catch (error) {
  showNotice(error.message);
}
