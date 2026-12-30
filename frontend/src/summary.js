import { compassPoint } from "./geo.js";
import { formatDay, stepDate } from "./time.js";

const HOUR = 3600 * 1000;
const PERIOD = 3 * HOUR;
const MIN_PERIODS = 4;
const DRY = 0.3;
const STRONG_GUST = 15;
const DANGEROUS_GUST = 25;
const PARTS = ["ночью", "утром", "днём", "вечером"];

function localHour(date, timeZone) {
  const options = { hour: "numeric", hourCycle: "h23", timeZone };
  return Number(new Intl.DateTimeFormat("en-US", options).format(date));
}

function signed(value) {
  const rounded = Math.round(value) + 0;
  if (rounded === 0) return "0";
  return rounded > 0 ? `+${rounded}` : `−${-rounded}`;
}

function temperatureText(hours) {
  const values = hours.map((hour) => hour.temperature);
  const low = signed(Math.min(...values));
  const high = signed(Math.max(...values));
  return low === high ? `${low} °C` : `от ${low} до ${high} °C`;
}

function cloudText(hours) {
  if (hours.some((hour) => hour.cloud_cover === undefined)) return null;
  const mean = hours.reduce((sum, hour) => sum + hour.cloud_cover, 0) / hours.length;
  if (mean < 25) return "ясно";
  if (mean < 60) return "переменная облачность";
  return mean < 85 ? "облачно" : "пасмурно";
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
  const snow = wet.every((hour) => hour.temperature <= 0);
  const rain = wet.every((hour) => hour.temperature > 2);
  const kind = snow ? "снег" : rain ? "дождь" : "дождь или мокрый снег";
  const [light, heavy] = snow ? [2, 7] : [3, 15];
  const strength = total < light ? "небольшой " : total >= heavy ? "сильный " : "";
  const when = PARTS.filter((part) => wet.some((hour) => hour.part === part));
  const time = when.length === PARTS.length ? "весь день" : join(when);
  const amount = total < 1 ? "меньше 1" : `около ${Math.round(total)}`;
  return `${time} ${strength}${kind}, ${amount} мм`;
}

function windText(hours) {
  const strongest = hours.reduce((best, hour) => (hour.wind_speed > best.wind_speed ? hour : best));
  if (strongest.wind_direction === null) return "штиль";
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
      text: sentence([
        temperatureText(hours),
        cloudText(hours),
        precipitationText(hours),
        windText(hours),
      ]),
      warning: warningText(hours),
    }));
}
