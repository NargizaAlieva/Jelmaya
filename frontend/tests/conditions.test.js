import assert from "node:assert/strict";
import test from "node:test";

import { conditionOf, isNight, windText } from "../src/conditions.js";
import { degrees, tenths } from "../src/numbers.js";

const hour = (temperature, precipitation, cloud_cover) => ({ temperature, precipitation, cloud_cover });

test("condition follows precipitation, then clouds", () => {
  assert.equal(conditionOf([hour(-5, 1, 90)]).kind, "snow");
  assert.equal(conditionOf([hour(8, 1, 90)]).kind, "rain");
  assert.equal(conditionOf([hour(1, 1, 90)]).kind, "sleet");
  assert.equal(conditionOf([hour(8, 0.1, 10)]).kind, "clear");
  assert.equal(conditionOf([hour(8, 0, 100)]).text, "пасмурно");
  assert.equal(conditionOf([{ temperature: 5 }]), null);
});

test("wind is described in words", () => {
  assert.equal(windText(0), "штиль");
  assert.equal(windText(7), "умеренный ветер");
  assert.equal(windText(40), "очень сильный ветер");
});

test("night follows the sun in Bishkek", () => {
  const night = (time) => isNight(new Date(time), 42.87, 74.59);
  assert.equal(night("2026-12-31T06:00Z"), false);
  assert.equal(night("2026-12-31T13:00Z"), true);
  assert.equal(night("2026-06-21T13:00Z"), false);
  assert.equal(night("2026-06-21T20:00Z"), true);
});

test("numbers use signs and commas", () => {
  assert.deepEqual([4.4, -0.3, -12.6].map(degrees), ["+4°", "0°", "−13°"]);
  assert.equal(tenths(1.25), "1,3");
});
