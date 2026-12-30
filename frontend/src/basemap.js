import { CITIES } from "./cities.js";

const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
const TIMEOUT = 8000;

const EMPTY_STYLE = {
  version: 8,
  sources: {},
  layers: [{ id: "background", type: "background", paint: { "background-color": "#eef0f2" } }],
};

const RUSSIAN_NAME = ["coalesce", ["get", "name:ru"], ["get", "name:latin"], ["get", "name"]];
const LABEL = ["match", RUSSIAN_NAME, "Киргизия", "Кыргызстан", RUSSIAN_NAME];
const COUNTRIES = ["Казахстан", "Киргизия", "Кыргызстан", "Узбекистан", "Таджикистан", "Туркмения", "Туркменистан"];
const OWN_NAMES = [...CITIES.flatMap(({ name, aliases }) => [name, ...aliases.split(" ")]), ...COUNTRIES];
const NOT_OWN = ["!", ["in", RUSSIAN_NAME, ["literal", OWN_NAMES]]];
const BORDER_COLOR = "#3d4856";
const WATER_COLOR = "#3f78a8";

const RELIEF_SOURCE = {
  type: "raster-dem",
  tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
  encoding: "terrarium",
  tileSize: 256,
  maxzoom: 12,
  attribution:
    '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Terrain Tiles</a>',
};

const RELIEF_LAYER = {
  id: "relief",
  type: "hillshade",
  source: "relief",
  paint: {
    "hillshade-exaggeration": 0.55,
    "hillshade-shadow-color": "#1c2733",
    "hillshade-highlight-color": "#ffffff",
    "hillshade-accent-color": "#33414f",
  },
};

const SHORE_LAYER = {
  id: "shore",
  type: "line",
  source: "openmaptiles",
  "source-layer": "water",
  paint: { "line-color": WATER_COLOR, "line-width": 1 },
};

function adapt(style) {
  for (const layer of style.layers) {
    const label = layer.layout?.["text-field"];
    if (label && JSON.stringify(label).includes("name")) layer.layout["text-field"] = LABEL;
    if (/^label_(city|town|country)/.test(layer.id)) layer.filter = ["all", layer.filter, NOT_OWN];
    if (layer["source-layer"] === "boundary" && layer.id !== "boundary_3") {
      layer.paint = { ...layer.paint, "line-color": BORDER_COLOR };
    }
    if (layer["source-layer"] === "waterway" && layer.type === "line") {
      layer.paint = { ...layer.paint, "line-color": WATER_COLOR };
    }
  }
  const isRiver = (layer) => layer["source-layer"] === "waterway" && layer.type === "line";
  const rivers = style.layers.filter(isRiver);
  const layers = style.layers.filter((layer) => !isRiver(layer));
  const border = layers.findIndex((layer) => layer["source-layer"] === "boundary");
  layers.splice(border, 0, RELIEF_LAYER, ...rivers, SHORE_LAYER);
  return { ...style, sources: { ...style.sources, relief: RELIEF_SOURCE }, layers };
}

export async function loadBasemap() {
  try {
    const response = await fetch(STYLE_URL, { signal: AbortSignal.timeout(TIMEOUT) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return { style: adapt(await response.json()), available: true };
  } catch {
    return { style: EMPTY_STYLE, available: false };
  }
}

export function layerAboveWeather(map) {
  return map.getLayer(RELIEF_LAYER.id) ? RELIEF_LAYER.id : undefined;
}
