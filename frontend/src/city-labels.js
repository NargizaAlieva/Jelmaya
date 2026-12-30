import { Marker } from "maplibre-gl";

import { CITIES } from "./cities.js";
import { element } from "./dom.js";
import { degrees, tenths, whole } from "./numbers.js";
import { placeOf } from "./places.js";
import { windFieldFrom } from "./wind-field.js";

const GAP = 6;
const FORMAT = {
  wind: whole,
  gust: whole,
  temperature: degrees,
  precipitation: (value) => (value < 0.1 ? "0" : tenths(value)),
  cloud: (value) => `${whole(value)}%`,
  pressure: whole,
};
const FIELD = {
  wind: "wind_speed",
  gust: "wind_gust",
  temperature: "temperature",
  precipitation: "precipitation",
  cloud: "cloud_cover",
  pressure: "pressure",
};

export class CityLabels {
  constructor(map, onSelect) {
    this.map = map;
    this.selected = null;
    this.request = null;
    this.items = CITIES.map((city) => {
      const value = element("b");
      const button = element("button", "city", city.name, value);
      button.type = "button";
      button.tabIndex = -1;
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        onSelect(placeOf(city));
      });
      const marker = new Marker({ element: button, anchor: "bottom", offset: [0, -6] });
      marker.setLngLat([city.lon, city.lat]).addTo(map);
      return { city, button, value };
    });
    const schedule = () => {
      this.request ??= requestAnimationFrame(() => {
        this.request = null;
        this.arrange();
      });
    };
    map.on("move", schedule);
    map.on("resize", schedule);
  }

  show(image, grid, range, layer, exact) {
    const field = windFieldFrom(image, grid, range);
    const sample = {};
    for (const { city, value } of this.items) {
      field.sample(city.lon, city.lat, sample);
      let number = layer === "wind" ? Math.hypot(sample.u, sample.v) : sample.u;
      if (city.name === this.selected) number = exact?.[FIELD[layer]] ?? number;
      value.textContent = FORMAT[layer](number);
    }
    this.arrange();
  }

  select(name) {
    this.selected = name;
    for (const { city, button } of this.items) {
      button.classList.toggle("selected", city.name === name);
    }
  }

  arrange() {
    const taken = [];
    const chosen = ({ city }) => (city.name === this.selected ? 0 : 1);
    const { clientWidth, clientHeight } = this.map.getContainer();
    for (const { city, button } of [...this.items].sort((a, b) => chosen(a) - chosen(b))) {
      const { x, y } = this.map.project([city.lon, city.lat]);
      const half = button.offsetWidth / 2 + GAP;
      const box = [x - half, y - button.offsetHeight - GAP * 2, x + half, y + GAP];
      const outside = x < 0 || y < 0 || x > clientWidth || y > clientHeight;
      const covered = taken.some(
        (other) => box[0] < other[2] && box[2] > other[0] && box[1] < other[3] && box[3] > other[1],
      );
      const visible = !outside && !covered;
      if (visible) taken.push(box);
      button.classList.toggle("away", !visible);
    }
  }
}
