export const DRY = 0.3;

const SKY = [
  [25, "clear", "ясно"],
  [60, "partly", "переменная облачность"],
  [85, "cloudy", "облачно"],
  [Infinity, "cloudy", "пасмурно"],
];
const FALLS = { snow: "снег", rain: "дождь", sleet: "дождь или мокрый снег" };
const WIND = [
  [0.5, "штиль"],
  [5, "слабый ветер"],
  [10, "умеренный ветер"],
  [15, "сильный ветер"],
  [Infinity, "очень сильный ветер"],
];

export function precipitationKind(hours) {
  const wet = hours.filter((hour) => hour.precipitation > 0);
  if (wet.every((hour) => hour.temperature <= 0)) return "snow";
  return wet.every((hour) => hour.temperature > 2) ? "rain" : "sleet";
}

export function skyText(cover) {
  return SKY.find(([limit]) => cover < limit)[2];
}

export function conditionOf(hours) {
  if (hours.some((hour) => hour.cloud_cover === undefined)) return null;
  const total = hours.reduce((sum, hour) => sum + hour.precipitation, 0);
  if (total >= DRY) {
    const kind = precipitationKind(hours);
    return { kind, text: FALLS[kind] };
  }
  const cover = hours.reduce((sum, hour) => sum + hour.cloud_cover, 0) / hours.length;
  const [, kind, text] = SKY.find(([limit]) => cover < limit);
  return { kind, text };
}

export function windText(speed) {
  return WIND.find(([limit]) => speed < limit)[1];
}

export function isNight(date, lat, lon) {
  const radians = Math.PI / 180;
  const day = (date - Date.UTC(date.getUTCFullYear(), 0, 1)) / 86400000;
  const tilt = -23.44 * Math.cos(((day + 10) * 2 * Math.PI) / 365.25) * radians;
  const hour = date.getUTCHours() + date.getUTCMinutes() / 60 + lon / 15;
  const angle = (hour - 12) * 15 * radians;
  const height =
    Math.sin(lat * radians) * Math.sin(tilt) +
    Math.cos(lat * radians) * Math.cos(tilt) * Math.cos(angle);
  return height < Math.sin(-0.83 * radians);
}
