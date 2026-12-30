import assert from "node:assert/strict";
import test from "node:test";

import { dayTitle, formatHour, isStale, nearestStepIndex, stepDate, utcOffset } from "../src/time.js";

const RUN = "2026-12-30T06:00Z";

test("step is added to the run time", () => {
  assert.equal(stepDate(RUN, 27).toISOString(), "2026-12-31T09:00:00.000Z");
});

test("nearest step is chosen and clamped to the forecast", () => {
  const steps = [0, 3, 6];
  assert.equal(nearestStepIndex(RUN, steps, new Date("2026-12-30T10:00Z")), 1);
  assert.equal(nearestStepIndex(RUN, steps, new Date("2026-12-29T00:00Z")), 0);
  assert.equal(nearestStepIndex(RUN, steps, new Date("2027-01-05T00:00Z")), 2);
});

test("forecast becomes stale after a day", () => {
  assert.equal(isStale(RUN, new Date("2026-12-31T05:00Z")), false);
  assert.equal(isStale(RUN, new Date("2026-12-31T07:00Z")), true);
});

test("local time differs between Bishkek and Tashkent", () => {
  const date = new Date("2026-12-30T12:00Z");
  assert.equal(formatHour(date, "Asia/Bishkek"), "18:00");
  assert.equal(formatHour(date, "Asia/Tashkent"), "17:00");
  assert.equal(utcOffset(date, "Asia/Bishkek"), "UTC+6");
});

test("near days are named with words", () => {
  const now = new Date("2026-12-30T20:00Z");
  const zone = "Asia/Bishkek";
  assert.equal(dayTitle(new Date("2026-12-31T06:00Z"), now, zone), "Сегодня");
  assert.equal(dayTitle(new Date("2026-12-31T18:00Z"), now, zone), "Завтра");
  assert.match(dayTitle(new Date("2027-01-02T06:00Z"), now, zone), /сб.*2/);
});
