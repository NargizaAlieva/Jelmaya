import {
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
import { CITIES } from "./cities.js";
import { ChatWindow } from "./chat-window.js";
import { CityLabels } from "./city-labels.js";
import { element } from "./dom.js";
import { isInside } from "./geo.js";
import { PALETTES, cssGradient, paletteRange } from "./palettes.js";
import { ParticleCanvas } from "./particle-canvas.js";
import { PlacePanel } from "./place-panel.js";
import { PlaceSearch } from "./place-search.js";
import { describePlace, placeOf } from "./places.js";
import { dayTitle, formatDay, formatMoment, isStale, nearestStepIndex, stepDate, utcOffset } from "./time.js";
import { WeatherLayer } from "./weather-layer.js";
import { windFieldFrom } from "./wind-field.js";

const FRAME_DELAY = 700;
const THUMB = 18;
const PLACE_ZOOM = 6;
const REFRESH_EVERY = 10 * 60 * 1000;
const REGION = [46.49, 35.13, 87.32, 55.44];
const ZOOM_LIMITS = { minZoom: 2, maxZoom: 12 };
const VIEW_LIMITS = [[20, 5], [114, 74]];
const SAVED_PLACE = "jelmaya-place";

const find = (id) => document.getElementById(id);
const notice = find("notice");
const slider = find("step");
const playButton = find("play");
const animateButton = find("animate");
const layerButtons = [...document.querySelectorAll("[data-layer]")];

let loadImage = createImageLoader();
const state = {
  run: null,
  outline: null,
  weather: null,
  particles: null,
  labels: null,
  layer: "temperature",
  first: 0,
  index: 0,
  frameRequest: 0,
  checkedAt: 0,
  placeRequest: 0,
  playback: 0,
  playing: false,
  place: null,
};

const panel = new PlacePanel({
  now: find("now"),
  forecast: find("forecast"),
  onStep: (step) => {
    stop();
    state.index = state.run.steps.indexOf(step);
    showFrame();
  },
});

function savedPlace() {
  try {
    const place = JSON.parse(localStorage.getItem(SAVED_PLACE));
    if (Number.isFinite(place?.lat) && Number.isFinite(place?.lon) && place.name) return place;
  } catch {
    return placeOf(CITIES[0]);
  }
  return placeOf(CITIES[0]);
}

function savePlace(place) {
  try {
    localStorage.setItem(SAVED_PLACE, JSON.stringify(place));
  } catch {
    return;
  }
}

function showNotice(message) {
  notice.textContent = message;
  notice.hidden = false;
}

function useRun(run, moment) {
  state.run = run;
  for (const button of layerButtons) button.disabled = !(button.dataset.layer in run.layers);
  const now = new Date();
  state.first = isStale(run.run, now) ? 0 : nearestStepIndex(run.run, run.steps, now);
  state.index = Math.max(state.first, nearestStepIndex(run.run, run.steps, moment));
  slider.min = state.first;
  slider.max = run.steps.length - 1;
  renderDays();
  find("run").textContent =
    `Прогноз ECMWF от ${formatMoment(new Date(run.run))}. Время вашего устройства, ${utcOffset(now)}.`;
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
  await Promise.all([showFrame(), loadPlace()]);
}

function currentStep() {
  return state.run.steps[state.index];
}

function shareOf(index) {
  const length = state.run.steps.length - 1 - state.first;
  return length ? (index - state.first) / length : 0;
}

function renderDays() {
  const now = new Date();
  const marks = [];
  let previous = null;
  state.run.steps.forEach((step, index) => {
    if (index < state.first) return;
    const date = stepDate(state.run.run, step);
    const day = formatDay(date);
    if (day === previous) return;
    previous = day;
    const mark = element("span", "", dayTitle(date, now));
    const share = shareOf(index);
    mark.style.left = `calc(${THUMB / 2}px + ${share} * (100% - ${THUMB}px))`;
    mark.dataset.share = share;
    marks.push(mark);
  });
  marks.forEach((mark, index) => {
    const end = marks[index + 1]?.dataset.share ?? 1;
    if (end - mark.dataset.share < 0.16) mark.textContent = "";
  });
  find("days").replaceChildren(...marks);
}

function renderLegend() {
  const palette = PALETTES[state.layer];
  const [low, high] = paletteRange(palette);
  const bar = element("div", "bar");
  bar.style.background = cssGradient(palette);
  const ticks = element("div", "ticks");
  for (const value of palette.ticks) {
    const tick = element("span", "", String(value).replace("-", "−"));
    tick.style.left = `${((value - low) / (high - low)) * 100}%`;
    ticks.append(tick);
  }
  const title = element("p", "", element("b", "", palette.title), `, ${palette.unit}`);
  find("legend").replaceChildren(title, bar, ticks);
}

function renderControls() {
  const text = formatMoment(stepDate(state.run.run, currentStep()));
  find("moment").textContent = text;
  slider.value = state.index;
  slider.style.setProperty("--share", shareOf(state.index));
  slider.setAttribute("aria-valuetext", text);
  for (const button of layerButtons) {
    button.setAttribute("aria-pressed", String(button.dataset.layer === state.layer));
  }
  panel.setStep(currentStep());
}

async function showFrame() {
  const request = (state.frameRequest += 1);
  const { run, layer } = state;
  renderControls();
  if (!state.weather) return;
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
    state.labels.show(image, run.grid, run.layers[layer], layer, panel.valueAt(step));
  } catch (error) {
    if (request !== state.frameRequest) return;
    stop();
    showNotice(error.message);
  }
}

function setPlaying(playing) {
  state.playing = playing;
  playButton.classList.toggle("playing", playing);
  playButton.setAttribute("aria-label", playing ? "Остановить" : "Показать по времени");
}

function stop() {
  setPlaying(false);
}

async function play() {
  const playback = (state.playback += 1);
  setPlaying(true);
  while (state.playing && playback === state.playback) {
    state.index = state.index + 1 < state.run.steps.length ? state.index + 1 : state.first;
    await Promise.all([
      showFrame(),
      new Promise((resolve) => {
        setTimeout(resolve, FRAME_DELAY);
      }),
    ]);
  }
}

async function loadPlace() {
  const request = (state.placeRequest += 1);
  const { place, run } = state;
  panel.open(place);
  if (!isInside(state.outline, place.lon, place.lat)) {
    panel.showError("Прогноз есть только для стран Средней Азии. Выберите место на цветной части карты.");
    return;
  }
  try {
    const forecast = await fetchPoint(run, place.lat, place.lon);
    if (request !== state.placeRequest) return;
    panel.showForecast(forecast, run.run, run.steps[state.first], currentStep());
    showFrame();
  } catch (error) {
    if (request === state.placeRequest) panel.showError(error.message);
  }
}

function openPlace(place, { move = true } = {}) {
  state.place = place;
  marker.setLngLat([place.lon, place.lat]).addTo(map);
  state.labels?.select(place.name);
  if (isInside(state.outline, place.lon, place.lat)) savePlace(place);
  if (move) {
    const zoom = Math.max(map.getZoom(), PLACE_ZOOM);
    map.easeTo({ center: [place.lon, place.lat], zoom });
  }
  return loadPlace();
}

function locate() {
  const button = find("locate");
  if (!navigator.geolocation) {
    showNotice("Браузер не умеет определять местоположение");
    return;
  }
  button.disabled = true;
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      button.disabled = false;
      openPlace(describePlace(coords.latitude, coords.longitude));
    },
    () => {
      button.disabled = false;
      showNotice("Не удалось узнать местоположение. Найдите город или нажмите на карту");
    },
    { timeout: 10000, maximumAge: REFRESH_EVERY },
  );
}

function setAnimation(enabled) {
  animateButton.setAttribute("aria-pressed", String(enabled));
  if (enabled) state.particles.start();
  else state.particles.stop();
}

function connectControls() {
  slider.disabled = false;
  playButton.disabled = false;
  find("locate").disabled = false;
  find("locate").addEventListener("click", locate);
  new PlaceSearch(find("search"), openPlace);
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
  map.on("click", ({ lngLat }) => {
    openPlace(describePlace(lngLat.lat, lngLat.lng), { move: false });
  });
}

async function connectChat() {
  if (!(await fetchChatEnabled().catch(() => false))) return;
  const place = () => state.place && { lat: state.place.lat, lon: state.place.lon };
  const chat = new ChatWindow(find("chat"), { send: sendQuestion, place });
  find("open-chat").hidden = false;
  find("open-chat").addEventListener("click", () => chat.open());
}

setWorkerUrl(workerUrl);
for (const button of [playButton, animateButton, find("locate"), ...layerButtons]) {
  button.disabled = true;
}
find("year").textContent = new Date().getFullYear();
find("open-about").addEventListener("click", () => find("about").showModal());
renderLegend();

const loading = Promise.all([fetchRuns(), fetchOutline()]);
loading.catch(() => {});
const basemap = await loadBasemap();
if (!basemap.available) showNotice("Подложка карты недоступна, показаны только данные прогноза");

const map = new MapView({
  container: "map",
  style: basemap.style,
  ...ZOOM_LIMITS,
  bounds: REGION,
  fitBoundsOptions: { padding: { top: 64, bottom: 24, left: 16, right: 16 } },
  maxBounds: VIEW_LIMITS,
  dragRotate: false,
  pitchWithRotate: false,
  renderWorldCopies: false,
  attributionControl: false,
});
map.touchZoomRotate.disableRotation();
map.addControl(new NavigationControl({ showCompass: false }), "bottom-right");
const marker = new Marker({ element: element("div", "pin") });

const mapReady = map.once("load");

async function showWeatherOnMap() {
  await mapReady;
  state.weather = new WeatherLayer("weather", state.outline);
  map.addLayer(state.weather, layerAboveWeather(map));
  state.particles = new ParticleCanvas(map, state.outline);
  state.labels = new CityLabels(map, openPlace);
  state.labels.select(state.place.name);
  animateButton.disabled = false;
  setAnimation(!matchMedia("(prefers-reduced-motion: reduce)").matches);
  await showFrame();
}

try {
  const [runs, outline] = await loading;
  if (runs.length === 0) {
    showNotice("Прогноз ещё не загружен");
  } else {
    useRun(runs[0], new Date());
    state.checkedAt = Date.now();
    state.outline = outline;
    connectControls();
    connectChat();
    await Promise.all([openPlace(savedPlace(), { move: false }), showWeatherOnMap()]);
    setInterval(refreshRun, REFRESH_EVERY / 10);
    document.addEventListener("visibilitychange", refreshRun);
  }
} catch (error) {
  showNotice(error.message);
}
