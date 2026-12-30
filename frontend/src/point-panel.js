import { compassPoint } from "./geo.js";
import { PALETTES, colorAt, textColorOn } from "./palettes.js";
import { formatDay, formatHour, stepDate } from "./time.js";

const COLUMNS = ["Время", "°C", "Ветер", "Порыв", "Откуда", "Осадки", "Облака", "гПа"];
const NOTE =
  "Ветер и порывы в м/с, осадки в мм за 3 часа, облачность в %. " +
  "Порыв: самый сильный за последний час. Давление: на уровне моря.";

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function numberCell(value, digits) {
  if (value === undefined) return element("td", "value", "–");
  return element("td", "value", value.toFixed(digits));
}

function colored(palette, value, digits) {
  const cell = numberCell(value, value === 0 ? 0 : digits);
  if (value === undefined) return cell;
  const color = colorAt(palette, value);
  cell.style.backgroundColor = `rgb(${color.join(" ")})`;
  cell.style.color = textColorOn(color);
  return cell;
}

function directionCell(degrees) {
  if (degrees === null) return element("td", "direction", "штиль");
  const cell = element("td", "direction");
  const arrow = element("span", "arrow", "↓");
  arrow.style.transform = `rotate(${degrees}deg)`;
  arrow.setAttribute("aria-hidden", "true");
  cell.append(arrow, ` ${compassPoint(degrees)}`);
  return cell;
}

function buildTable(forecast, runTime) {
  const table = element("table");
  const head = element("tr");
  for (const title of COLUMNS) {
    const cell = element("th", "", title);
    cell.scope = "col";
    head.append(cell);
  }
  table.append(element("thead"));
  table.tHead.append(head);

  const body = element("tbody");
  let day = null;
  for (const hour of forecast.hours) {
    const date = stepDate(runTime, hour.step);
    const currentDay = formatDay(date);
    if (currentDay !== day) {
      const row = element("tr", "day");
      const cell = element("th", "", currentDay);
      cell.colSpan = COLUMNS.length;
      cell.scope = "colgroup";
      row.append(cell);
      body.append(row);
      day = currentDay;
    }
    const row = element("tr", "hour");
    row.dataset.step = hour.step;
    row.append(
      element("td", "", formatHour(date)),
      colored(PALETTES.temperature, Math.round(hour.temperature) + 0, 0),
      colored(PALETTES.wind, hour.wind_speed, 1),
      colored(PALETTES.gust, hour.wind_gust, 1),
      directionCell(hour.wind_direction),
      colored(PALETTES.precipitation, hour.precipitation, 1),
      numberCell(hour.cloud_cover, 0),
      numberCell(hour.pressure, 0),
    );
    body.append(row);
  }
  table.append(body);
  return table;
}

export class PointPanel {
  constructor(root) {
    this.root = root;
    this.title = root.querySelector("h2");
    this.content = root.querySelector(".content");
  }

  open(lat, lon) {
    this.title.textContent = `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
    this.content.replaceChildren(element("p", "", "Загрузка…"));
    this.root.hidden = false;
  }

  close() {
    this.root.hidden = true;
  }

  showError(message) {
    this.content.replaceChildren(element("p", "", message));
  }

  showForecast(forecast, runTime, step) {
    this.content.replaceChildren(buildTable(forecast, runTime), element("p", "note", NOTE));
    this.highlight(step);
    const current = this.content.querySelector(".current");
    if (current) this.content.scrollTop = current.offsetTop - this.content.clientHeight / 3;
  }

  highlight(step) {
    for (const row of this.content.querySelectorAll("tr.hour")) {
      row.classList.toggle("current", Number(row.dataset.step) === step);
    }
  }
}
