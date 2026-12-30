import { DRY, precipitationKind, skyText } from "./conditions.js";
import { compassPoint } from "./geo.js";
import { formatDay, stepDate } from "./time.js";

const HOUR = 3600 * 1000;
const PERIOD = 3 * HOUR;
const MIN_PERIODS = 4;
const STRONG_GUST = 15;
const DANGEROUS_GUST = 25;
const PARTS = ["ночью", "утром", "днём", "вечером"];

function localHour(date, timeZone) {
  const options = { hour: "numeric", hourCycle: "h23", timeZone };
  return Number(new Intl.DateTimeFormat("en-US", options).format(date));
}

function cloudText(hours) {
  if (hours.some((hour) => hour.cloud_cover === undefined)) return null;
  const mean = hours.reduce((sum, hour) => sum + hour.cloud_cover, 0) / hours.length;
  const total = hours.reduce((sum, hour) => sum + hour.precipitation, 0);
  if (mean < 25 && total >= DRY) return null;
  return skyText(mean);
}

function join(parts) {
  if (parts.length < 2) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} и ${parts.at(-1)}`;
}

function precipitationText(hours) {
  if (hours.some((hour) => hour.precipitation === undefined)) return null;
  const total = hours.reduce((sum, hour) => sum + hour.precipitation, 0);
  if (total < DRY) return "без осадков";
  const wet = hours.filter((hour) => hour.precipitation > 0);
  const type = precipitationKind(hours);
  const kind = { snow: "снег", rain: "дождь", sleet: "дождь или мокрый снег" }[type];
  const [light, heavy] = type === "snow" ? [2, 7] : [3, 15];
  const strength = total < light ? "небольшой " : total >= heavy ? "сильный " : "";
  const when = PARTS.filter((part) => wet.some((hour) => hour.part === part));
  const time = when.length === PARTS.length ? "весь день" : join(when);
  const amount = total < 1 ? "меньше 1" : `около ${Math.round(total)}`;
  return `${time} ${strength}${kind}, ${amount} мм`;
}

function windText(hours) {
  const strongest = hours.reduce((best, hour) => (hour.wind_speed > best.wind_speed ? hour : best));
  if (Math.round(strongest.wind_speed) === 0) return "штиль";
  const from = compassPoint(strongest.wind_direction);
  const gust = Math.max(...hours.map((hour) => hour.wind_gust ?? 0));
  const gusts = gust >= strongest.wind_speed + 3 ? `, порывы до ${Math.round(gust)} м/с` : "";
  return `ветер ${from} до ${Math.round(strongest.wind_speed)} м/с${gusts}`;
}

function warningText(hours) {
  const gust = Math.max(...hours.map((hour) => hour.wind_gust ?? 0));
  if (gust >= DANGEROUS_GUST) return "Опасно сильный ветер.";
  return gust >= STRONG_GUST ? "Сильный ветер." : null;
}

function sentence(parts) {
  const text = parts.filter(Boolean).join("; ");
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
}

export function summarize(forecast, runTime, now, timeZone) {
  const days = new Map();
  for (const hour of forecast.hours) {
    const end = stepDate(runTime, hour.step);
    if (end <= now) continue;
    const middle = new Date(end - PERIOD / 2);
    const day = formatDay(middle, timeZone);
    if (!days.has(day)) days.set(day, []);
    const part = PARTS[Math.floor(localHour(middle, timeZone) / 6)];
    days.get(day).push({ ...hour, part });
  }
  return [...days]
    .filter(([, hours], index) => index === 0 || hours.length >= MIN_PERIODS)
    .map(([day, hours]) => ({
      day,
      text: sentence([cloudText(hours), precipitationText(hours), windText(hours)]),
      warning: warningText(hours),
    }));
}

export function groupByDay(hours, runTime, timeZone) {
  const days = new Map();
  for (const hour of hours) {
    const date = stepDate(runTime, hour.step);
    const day = formatDay(date, timeZone);
    if (!days.has(day)) days.set(day, { day, date, hours: [] });
    days.get(day).hours.push(hour);
  }
  return [...days.values()].map((item) => {
    const temperatures = item.hours.map((hour) => hour.temperature);
    return { ...item, low: Math.min(...temperatures), high: Math.max(...temperatures) };
  });
}
