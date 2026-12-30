const HOUR = 3600 * 1000;
const STALE_AFTER_HOURS = 24;

export function stepDate(run, step) {
  return new Date(Date.parse(run) + step * HOUR);
}

export function nearestStepIndex(run, steps, now) {
  let best = 0;
  steps.forEach((step, index) => {
    const distance = Math.abs(stepDate(run, step) - now);
    if (distance < Math.abs(stepDate(run, steps[best]) - now)) best = index;
  });
  return best;
}

export function isStale(run, now) {
  return now - Date.parse(run) > STALE_AFTER_HOURS * HOUR;
}

export function formatMoment(date, timeZone) {
  return new Intl.DateTimeFormat("ru-RU", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(date);
}

export function formatDay(date, timeZone) {
  return new Intl.DateTimeFormat("ru-RU", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone,
  }).format(date);
}

export function formatHour(date, timeZone) {
  return new Intl.DateTimeFormat("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(date);
}

export function utcOffset(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZoneName: "shortOffset",
    timeZone,
  }).formatToParts(date);
  const offset = parts.find((part) => part.type === "timeZoneName").value;
  return offset.replace("GMT", "UTC");
}

export function dayTitle(date, now, timeZone) {
  const day = formatDay(date, timeZone);
  if (day === formatDay(now, timeZone)) return "Сегодня";
  if (day === formatDay(new Date(now.getTime() + 24 * HOUR), timeZone)) return "Завтра";
  return new Intl.DateTimeFormat("ru-RU", { weekday: "short", day: "numeric", timeZone }).format(date);
}
