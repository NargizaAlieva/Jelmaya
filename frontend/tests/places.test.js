import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { CITIES } from "../src/cities.js";
import { isInside } from "../src/geo.js";
import { describePlace, distanceKm, searchCities } from "../src/places.js";

const OUTLINE = JSON.parse(await readFile(new URL("../public/outline.json", import.meta.url)));

test("every city is on the map and listed once", () => {
  const outside = CITIES.filter(({ lat, lon }) => !isInside(OUTLINE, lon, lat));
  assert.deepEqual(outside, []);
  assert.equal(new Set(CITIES.map((city) => city.name)).size, CITIES.length);
});

test("search understands old, latin and partial names", () => {
  assert.equal(searchCities("биш")[0].name, "Бишкек");
  assert.equal(searchCities("Osh")[0].name, "Ош");
  assert.equal(searchCities("алма-ата")[0].name, "Алматы");
  assert.equal(searchCities("джалал абад")[0].name, "Джалал-Абад");
  assert.equal(searchCities("").length, 6);
  assert.deepEqual(searchCities("лондон"), []);
});

test("a point is described by the nearest city", () => {
  assert.equal(describePlace(42.9, 74.6).name, "Бишкек");
  assert.match(describePlace(42.2, 77.5).detail, /^\d+ км от г\. /);
  assert.ok(Math.abs(distanceKm({ lat: 42.87, lon: 74.59 }, { lat: 43.24, lon: 76.89 }) - 191) < 3);
});
