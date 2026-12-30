import { writeFile } from "node:fs/promises";

import { merge } from "topojson-client";
import { topology } from "topojson-server";
import { presimplify, simplify } from "topojson-simplify";

const COUNTRIES = {
  Kazakhstan: "R214665",
  Kyrgyzstan: "R178009",
  Uzbekistan: "R196240",
  Tajikistan: "R214626",
  Turkmenistan: "R223026",
};
const MIN_TRIANGLE_AREA = 1e-6;
const TARGET = new URL("../public/outline.json", import.meta.url);

const query = new URLSearchParams({
  osm_ids: Object.values(COUNTRIES).join(","),
  format: "jsonv2",
  polygon_geojson: "1",
  "accept-language": "en",
});
const response = await fetch(`https://nominatim.openstreetmap.org/lookup?${query}`, {
  headers: { "User-Agent": "boundary-fetch/1.0" },
});
if (!response.ok) throw new Error(`Nominatim: HTTP ${response.status}`);
const places = await response.json();

const received = places.map((place) => place.name).sort();
const expected = Object.keys(COUNTRIES).sort();
if (received.join() !== expected.join()) throw new Error(`Unexpected countries: ${received}`);

const objects = Object.fromEntries(places.map((place) => [place.name, place.geojson]));
const simplified = simplify(presimplify(topology(objects)), MIN_TRIANGLE_AREA);
const outline = merge(simplified, Object.values(simplified.objects));

const rounded = {
  attribution: "© OpenStreetMap contributors, ODbL 1.0",
  type: outline.type,
  coordinates: outline.coordinates.map((polygon) =>
    polygon.map((ring) => ring.map(([lon, lat]) => [Number(lon.toFixed(4)), Number(lat.toFixed(4))])),
  ),
};
await writeFile(TARGET, `${JSON.stringify(rounded)}\n`);

const rings = rounded.coordinates.flat();
console.log(`${rounded.coordinates.length} polygons, ${rings.length} rings, ${rings.flat().length} points`);
