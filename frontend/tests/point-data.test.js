import assert from "node:assert/strict";
import test from "node:test";

import { locatePoint, readForecast } from "../src/point-data.js";

const RUN = {
  block: 2,
  steps: [0, 3],
  grid: { width: 3, height: 3, north: 43, west: 74, dx: 0.5, dy: 0.5 },
  variables: { u10: { scale: 0.01 }, v10: { scale: 0.01 }, t2m: { scale: 0.01 } },
};

test("point is found in its block", () => {
  assert.deepEqual(locatePoint(RUN, 42.1, 74.9), { row: 2, col: 2, file: "1_1.bin" });
  assert.deepEqual(locatePoint(RUN, 43, 74), { row: 0, col: 0, file: "0_0.bin" });
  assert.equal(locatePoint(RUN, 44, 74), null);
  assert.equal(locatePoint(RUN, 43, 76), null);
});

test("values are read from a narrow edge block", () => {
  const values = [0, 0, 300, 0, 0, 0, 400, 0, 0, 0, -512, 1234];
  const { hours } = readForecast(RUN, { row: 1, col: 2 }, Int16Array.from(values).buffer);
  assert.deepEqual(hours, [
    { step: 0, temperature: -5.1, wind_speed: 5, wind_direction: 217 },
    { step: 3, temperature: 12.3, wind_speed: 0, wind_direction: null },
  ]);
});

test("new variables appear when the run has them", () => {
  const run = { ...RUN, variables: { ...RUN.variables, pressure: { scale: 0.1 }, cloud: { scale: 1 } } };
  const values = new Int16Array(5 * 4 * 2);
  values.set([10253, 9987], 3 * 8);
  values.set([40, 100], 4 * 8);
  const { hours } = readForecast(run, { row: 0, col: 0 }, values.buffer);
  assert.deepEqual(hours.map((hour) => hour.pressure), [1025.3, 998.7]);
  assert.deepEqual(hours.map((hour) => hour.cloud_cover), [40, 100]);
  assert.equal("precipitation" in hours[0], false);
});
