import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  compassPoint,
  gridBounds,
  isInside,
  latitudeAt,
  longitudeAt,
  mercatorX,
  mercatorY,
  outlineMesh,
} from "../src/geo.js";

const OUTLINE = JSON.parse(await readFile(new URL("../public/outline.json", import.meta.url)));

const GRID = { width: 421, height: 211, north: 56, west: 46, dx: 0.1, dy: 0.1 };

test("mercator matches known points", () => {
  assert.equal(mercatorX(0), 0.5);
  assert.ok(Math.abs(mercatorY(0) - 0.5) < 1e-12);
  assert.ok(Math.abs(mercatorY(85.0511287798) - 0) < 1e-9);
});

test("mercator converts back to degrees", () => {
  assert.ok(Math.abs(latitudeAt(mercatorY(42.87)) - 42.87) < 1e-9);
  assert.ok(Math.abs(longitudeAt(mercatorX(74.59)) - 74.59) < 1e-9);
});

test("grid bounds cover the region", () => {
  const { west, east, north, south } = gridBounds(GRID);
  assert.deepEqual([west, north], [46, 56]);
  assert.ok(Math.abs(east - 88) < 1e-9);
  assert.ok(Math.abs(south - 35) < 1e-9);
});

test("mesh covers polygons without their holes", () => {
  const square = (from, to) => [[from, from], [to, from], [to, to], [from, to], [from, from]];
  const outline = { coordinates: [[square(0, 10), square(4, 6)], [square(20, 21)]] };
  const { vertices, indices } = outlineMesh(outline);
  let area = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => {
      const at = indices[i + k] * 2;
      return [vertices[at], vertices[at + 1]];
    });
    area += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
  }
  const box = (from, to) => (mercatorX(to) - mercatorX(from)) * (mercatorY(from) - mercatorY(to));
  assert.ok(Math.abs(area / (box(0, 10) - box(4, 6) + box(20, 21)) - 1) < 1e-3);
});

test("capitals and enclaves are inside, neighbours are outside", () => {
  const inside = {
    Bishkek: [74.59, 42.87],
    Tashkent: [69.24, 41.31],
    Astana: [71.43, 51.13],
    Dushanbe: [68.78, 38.56],
    Ashgabat: [58.38, 37.95],
    Sokh: [71.13, 39.96],
  };
  const outside = {
    Urumqi: [87.6, 43.8],
    Kashgar: [75.99, 39.47],
    Kabul: [69.17, 34.53],
    Mashhad: [59.6, 36.3],
    Omsk: [73.37, 54.98],
    Baku: [49.87, 40.41],
  };
  for (const [name, point] of Object.entries(inside)) assert.ok(isInside(OUTLINE, ...point), name);
  for (const [name, point] of Object.entries(outside)) assert.ok(!isInside(OUTLINE, ...point), name);
});

test("compass names wrap around north", () => {
  assert.equal(compassPoint(0), "С");
  assert.equal(compassPoint(359), "С");
  assert.equal(compassPoint(264), "З");
  assert.equal(compassPoint(135), "ЮВ");
});
