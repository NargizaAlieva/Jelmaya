import assert from "node:assert/strict";
import test from "node:test";

import { mercatorX, mercatorY } from "../src/geo.js";
import { POINT_SIZE, Particles, TRAIL_POINTS } from "../src/particles.js";
import { WindField } from "../src/wind-field.js";

const RANGE = { min: -64, max: 63.5 };
const GRID = { width: 3, height: 2, north: 50, west: 60, dx: 10, dy: 10 };
const encode = (value) => (value - RANGE.min) * 2;

function fieldOf(winds) {
  const pixels = Uint8ClampedArray.from(winds.flatMap(([u, v]) => [encode(u), encode(v), 0, 255]));
  return new WindField(pixels, GRID, RANGE);
}

function uniformField(u, v) {
  return fieldOf(Array.from({ length: 6 }, () => [u, v]));
}

const VIEW = {
  left: mercatorX(65),
  right: mercatorX(75),
  top: mercatorY(48),
  bottom: mercatorY(42),
  worldSize: 8192,
};
const ORIGIN = { x: mercatorX(70), y: mercatorY(45) };

test("wind is exact at grid points and blended between them", () => {
  const field = fieldOf([[0, 0], [10, 4], [20, 0], [0, 0], [10, 8], [20, 0]]);
  const wind = {};
  assert.equal(field.sample(70, 50, wind), true);
  assert.deepEqual([wind.u, wind.v], [10, 4]);
  field.sample(75, 45, wind);
  assert.deepEqual([wind.u, wind.v], [15, 3]);
  assert.equal(field.sample(80, 40, wind), true);
  assert.deepEqual([wind.u, wind.v], [20, 0]);
});

test("wind outside the grid is unavailable", () => {
  const field = uniformField(1, 1);
  assert.equal(field.sample(59.9, 45, {}), false);
  assert.equal(field.sample(70, 50.1, {}), false);
  assert.equal(field.sample(NaN, 45, {}), false);
});

function headAfter(u, v, frames, seconds, worldSize = VIEW.worldSize) {
  const particles = new Particles(ORIGIN, () => 0.5);
  const view = { ...VIEW, worldSize };
  particles.resize(1, view);
  particles.age[0] = 0;
  const start = [particles.points[0], particles.points[1]];
  for (let i = 0; i < frames; i += 1) particles.advance(seconds, view, uniformField(u, v));
  return [
    (particles.points[0] - start[0]) * worldSize,
    (particles.points[1] - start[1]) * worldSize,
    particles,
  ];
}

test("west wind moves particles east and south wind moves them north", () => {
  const [eastX, eastY] = headAfter(10, 0, 10, 0.02);
  assert.ok(eastX > 0 && Math.abs(eastY) < 0.01);
  const [northX, northY] = headAfter(0, 10, 10, 0.02);
  assert.ok(northY < 0 && Math.abs(northX) < 0.01);
});

test("speed on screen depends neither on frame rate nor on zoom", () => {
  const [slow] = headAfter(10, 0, 10, 0.04);
  const [fast] = headAfter(10, 0, 40, 0.01);
  const [close] = headAfter(10, 0, 10, 0.04, VIEW.worldSize * 16);
  assert.ok(Math.abs(slow - fast) < 0.05);
  assert.ok(Math.abs(slow - close) < 0.05);
});

test("long pauses do not throw particles across the map", () => {
  const [shift] = headAfter(10, 0, 1, 60);
  assert.ok(shift < 5);
});

test("trail follows the head and ends invisible", () => {
  const [, , particles] = headAfter(10, 0, 50, 0.02);
  const { points } = particles;
  for (let k = 1; k < TRAIL_POINTS; k += 1) {
    assert.ok(points[k * POINT_SIZE] <= points[(k - 1) * POINT_SIZE]);
    assert.ok(points[k * POINT_SIZE + 2] < points[(k - 1) * POINT_SIZE + 2]);
  }
  assert.equal(points[(TRAIL_POINTS - 1) * POINT_SIZE + 2], 0);
});

test("particles stay in the visible area", () => {
  const particles = new Particles(ORIGIN);
  particles.resize(200, VIEW);
  const field = uniformField(60, 20);
  for (let i = 0; i < 400; i += 1) particles.advance(0.04, VIEW, field);
  const margin = (70 * 7 * 0.05) / VIEW.worldSize;
  for (let i = 0; i < 200; i += 1) {
    const x = particles.points[i * TRAIL_POINTS * POINT_SIZE] + ORIGIN.x;
    assert.ok(x >= VIEW.left - margin && x <= VIEW.right + margin);
  }
});
