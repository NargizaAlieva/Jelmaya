import assert from "node:assert/strict";
import test from "node:test";

import { PALETTES, colorAt, paletteRange, rampPixels, shadeAt, textColorOn } from "../src/palettes.js";

test("colors match stops and blend between them", () => {
  const palette = { stops: [[0, "#000000"], [10, "#ffffff"]] };
  assert.deepEqual(colorAt(palette, 0), [0, 0, 0]);
  assert.deepEqual(colorAt(palette, 5), [128, 128, 128]);
  assert.deepEqual(colorAt(palette, 10), [255, 255, 255]);
});

test("values outside the palette use the edge colors", () => {
  const palette = { stops: [[0, "#102030"], [10, "#405060"]] };
  assert.deepEqual(colorAt(palette, -50), [16, 32, 48]);
  assert.deepEqual(colorAt(palette, 50), [64, 80, 96]);
});

test("ramp starts and ends with the edge colors", () => {
  for (const palette of Object.values(PALETTES)) {
    const [low, high] = paletteRange(palette);
    const pixels = rampPixels(palette);
    assert.deepEqual([...pixels.slice(0, 4)], shadeAt(palette, low));
    assert.deepEqual([...pixels.slice(-4)], shadeAt(palette, high));
  }
});

test("transparent colors are shown over white in the table", () => {
  const palette = { stops: [[0, "#00000000"], [10, "#000000ff"]] };
  assert.deepEqual(shadeAt(palette, 0), [0, 0, 0, 0]);
  assert.deepEqual(colorAt(palette, 0), [255, 255, 255]);
  assert.deepEqual(colorAt(palette, 10), [0, 0, 0]);
});

test("text stays readable on light and dark colors", () => {
  assert.equal(textColorOn([255, 255, 255]), "#000000");
  assert.equal(textColorOn([94, 60, 153]), "#ffffff");
});
