import assert from "node:assert/strict";
import test from "node:test";

import { groupByDay, summarize } from "../src/summary.js";

const RUN = "2026-12-30T18:00Z";
const ZONE = "Asia/Bishkek";
const CALM = {
  temperature: 5,
  wind_speed: 2,
  wind_direction: 270,
  wind_gust: 4,
  precipitation: 0,
  cloud_cover: 10,
};

function forecast(changes = {}, count = 8) {
  const hours = Array.from({ length: count }, (_, index) => {
    const step = (index + 1) * 3;
    return { step, ...CALM, ...changes[step] };
  });
  return { hours };
}

function first(changes) {
  return summarize(forecast(changes), RUN, new Date(RUN), ZONE)[0];
}

test("calm day is described in one sentence", () => {
  const day = first({});
  assert.match(day.day, /31 дек/);
  assert.equal(day.text, "Ясно; без осадков; ветер З до 2 м/с.");
  assert.equal(day.warning, null);
});

test("midnight step belongs to the evening before it", () => {
  const days = summarize(forecast({}, 12), RUN, new Date(RUN), ZONE);
  assert.equal(days.length, 2);
  assert.match(days[1].day, /1 янв/);
});

test("short last day is left out", () => {
  assert.equal(summarize(forecast({}, 10), RUN, new Date(RUN), ZONE).length, 1);
});

test("past hours are not described", () => {
  const changes = { 3: { precipitation: 5 } };
  const [day] = summarize(forecast(changes), RUN, new Date("2026-12-31T00:00Z"), ZONE);
  assert.match(day.text, /без осадков/);
  assert.deepEqual(summarize(forecast(), RUN, new Date("2027-01-05T00:00Z"), ZONE), []);
});

test("precipitation type, strength and time", () => {
  assert.match(first({ 12: { precipitation: 4 } }).text, /^Утром дождь, около 4 мм/);
  const snow = { temperature: -4, precipitation: 0.4 };
  assert.match(first({ 3: snow, 21: snow }).text, /^Ночью и вечером небольшой снег, меньше 1 мм/);
  assert.match(
    first({ 15: { temperature: 1, precipitation: 20 } }).text,
    /^Днём сильный дождь или мокрый снег, около 20 мм/,
  );
});

test("gusts and warnings", () => {
  const windy = first({ 6: { wind_speed: 9, wind_direction: 0, wind_gust: 17 } });
  assert.match(windy.text, /ветер С до 9 м\/с, порывы до 17 м\/с/);
  assert.equal(windy.warning, "Сильный ветер.");
  assert.equal(first({ 6: { wind_gust: 26 } }).warning, "Опасно сильный ветер.");
});

test("old forecasts without details still work", () => {
  const hours = [{ step: 3, temperature: 0.2, wind_speed: 0, wind_direction: null }];
  const [day] = summarize({ hours }, RUN, new Date(RUN), ZONE);
  assert.equal(day.text, "Штиль.");
});

test("days start at local midnight and know their range", () => {
  const changes = { 3: { temperature: -7 }, 24: { temperature: 9 } };
  const days = groupByDay(forecast(changes).hours, RUN, ZONE);
  assert.deepEqual(days.map((day) => day.hours.length), [7, 1]);
  assert.deepEqual([days[0].low, days[0].high, days[1].high], [-7, 5, 9]);
});
