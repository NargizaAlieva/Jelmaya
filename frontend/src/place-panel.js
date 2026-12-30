import { conditionOf, isNight, windText } from "./conditions.js";
import { element } from "./dom.js";
import { compassPoint } from "./geo.js";
import { weatherIcon } from "./icons.js";
import { degrees, tenths, whole } from "./numbers.js";
import { PALETTES, colorAt, textColorOn } from "./palettes.js";
import { groupByDay, summarize } from "./summary.js";
import { dayTitle, formatHour, formatMoment, stepDate } from "./time.js";

const NOW = 2 * 3600 * 1000;

function arrow(direction) {
  const node = element("span", "arrow", "↓");
  node.style.transform = `rotate(${direction}deg)`;
  node.setAttribute("aria-hidden", "true");
  return node;
}

function windParts({ wind_speed: speed, wind_direction: direction }, named = false) {
  if (Math.round(speed) === 0) return ["штиль"];
  const from = named ? ` ${compassPoint(direction)}` : "";
  return [arrow(direction), ` ${whole(speed)} м/с${from}`];
}

function fact(title, ...value) {
  return element("div", "", element("dt", "", title), element("dd", "", ...value));
}

function facts(hour) {
  const items = [fact("Ветер", ...windParts(hour, true))];
  if (hour.wind_gust !== undefined) {
    items.push(
      fact("Порывы", `${whole(hour.wind_gust)} м/с`),
      fact("Осадки за 3 ч", hour.precipitation ? `${tenths(hour.precipitation)} мм` : "нет"),
      fact("Давление", `${whole(hour.pressure)} гПа`),
    );
  }
  return element("dl", "facts", ...items);
}

function temperatureChip(value) {
  const chip = element("b", "chip", degrees(value));
  const color = colorAt(PALETTES.temperature, value);
  chip.style.backgroundColor = `rgb(${color.join(" ")})`;
  chip.style.color = textColorOn(color);
  return chip;
}

function correctionNote({ station, distance_km: distance, temperature, wind }) {
  const signed = (value) => `${value > 0 ? "+" : ""}${tenths(value)}`;
  const shifts = [];
  if (temperature) shifts.push(`температура ${signed(temperature)} °C`);
  if (wind) shifts.push(`ветер ${signed(wind)} м/с`);
  const text = `Уточнено по станции ${station} (${distance} км): ${shifts.join(", ")}.`;
  return element("p", "note", text);
}

export class PlacePanel {
  constructor({ now, forecast, onStep }) {
    this.now = now;
    this.forecastBox = forecast;
    this.onStep = onStep;
    this.data = null;
  }

  open(place) {
    this.place = place;
    this.data = null;
    this.now.replaceChildren(this.heading(), element("p", "loading", "Загружаю прогноз…"));
    this.forecastBox.replaceChildren();
  }

  heading() {
    return element(
      "div",
      "heading",
      element("h2", "", this.place.name),
      element("p", "detail", this.place.detail),
    );
  }

  showError(message) {
    this.now.replaceChildren(this.heading(), element("p", "loading", message));
    this.forecastBox.replaceChildren();
  }

  showForecast(forecast, runTime, firstStep, step) {
    const hours = forecast.hours.filter((hour) => hour.step >= firstStep);
    const today = new Date();
    const texts = summarize(forecast, runTime, today);
    this.data = { runTime, hours, days: groupByDay(hours, runTime), correction: forecast.correction };
    for (const day of this.data.days) {
      day.title = dayTitle(day.date, today);
      day.summary = texts.find((text) => text.day === day.day);
    }
    this.day = null;
    this.setStep(step);
  }

  setStep(step) {
    if (!this.data) return;
    const hour = this.data.hours.find((item) => item.step === step);
    if (!hour) return;
    this.renderNow(hour);
    const day = this.data.days.find((item) => item.hours.includes(hour));
    if (day !== this.day) this.renderDay(day);
    for (const row of this.forecastBox.querySelectorAll(".hour")) {
      const current = Number(row.dataset.step) === step;
      row.setAttribute("aria-pressed", String(current));
    }
  }

  valueAt(step) {
    return this.data?.hours.find((item) => item.step === step);
  }

  night(date) {
    return isNight(date, this.place.lat, this.place.lon);
  }

  renderNow(hour) {
    const date = stepDate(this.data.runTime, hour.step);
    const condition = conditionOf([hour]);
    const current = Math.abs(date - Date.now()) < NOW;
    const words = [condition?.text, windText(hour.wind_speed)].filter(Boolean).join(", ");
    this.now.replaceChildren(
      this.heading(),
      element("p", "when", current ? "Сейчас" : formatMoment(date)),
      element(
        "div",
        "main",
        element("strong", "temperature", degrees(hour.temperature)),
        weatherIcon(condition, this.night(date)),
      ),
      element("p", "words", words),
      facts(hour),
    );
  }

  renderDay(day) {
    this.day = day;
    const focused = document.activeElement?.dataset?.day;
    const cards = this.data.days.map((item) => {
      const card = element(
        "button",
        "day",
        element("span", "", item.title),
        weatherIcon(conditionOf(item.hours)),
        element("b", "", degrees(item.high)),
        element("span", "low", degrees(item.low)),
      );
      card.type = "button";
      card.dataset.day = item.day;
      card.setAttribute("aria-pressed", String(item === day));
      card.addEventListener("click", () => this.onStep(this.middayStep(item)));
      return card;
    });
    const parts = [element("div", "days", ...cards)];
    if (day.summary) {
      if (day.summary.warning) parts.push(element("p", "warning", day.summary.warning));
      parts.push(element("p", "summary", day.summary.text));
    }
    parts.push(element("div", "hours", ...day.hours.map((hour) => this.hourRow(hour))));
    if (this.data.correction) parts.push(correctionNote(this.data.correction));
    this.forecastBox.replaceChildren(...parts);
    if (focused) cards.find((card) => card.dataset.day === focused)?.focus();
  }

  middayStep({ hours }) {
    const noon = (hour) => Math.abs(stepDate(this.data.runTime, hour.step).getHours() - 13);
    if (hours[0] === this.data.hours[0]) return hours[0].step;
    return hours.reduce((best, hour) => (noon(hour) < noon(best) ? hour : best)).step;
  }

  hourRow(hour) {
    const date = stepDate(this.data.runTime, hour.step);
    const condition = conditionOf([hour]);
    const icon = weatherIcon(condition, this.night(date));
    const rain = hour.precipitation ? `${tenths(hour.precipitation)} мм` : "";
    const row = element(
      "button",
      "hour",
      element("span", "time", formatHour(date)),
      icon,
      temperatureChip(hour.temperature),
      element("span", "wind", ...windParts(hour)),
      element("span", "rain", rain),
    );
    if (condition) icon.after(element("span", "hidden", condition.text));
    row.type = "button";
    row.dataset.step = hour.step;
    row.addEventListener("click", () => this.onStep(hour.step));
    return row;
  }
}
