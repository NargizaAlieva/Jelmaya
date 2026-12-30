import { element } from "./dom.js";
import { placeOf, searchCities } from "./places.js";

export class PlaceSearch {
  constructor(root, onSelect) {
    this.input = root.querySelector("input");
    this.list = root.querySelector("ul");
    this.onSelect = onSelect;
    this.active = -1;
    this.found = [];
    this.input.addEventListener("focus", () => this.open());
    this.input.addEventListener("input", () => this.open());
    this.input.addEventListener("blur", () => this.close());
    this.input.addEventListener("keydown", (event) => this.press(event));
    this.list.addEventListener("pointerdown", (event) => event.preventDefault());
  }

  open() {
    this.found = searchCities(this.input.value);
    this.active = this.input.value.trim() && this.found.length ? 0 : -1;
    this.render();
    this.list.hidden = false;
    this.input.setAttribute("aria-expanded", "true");
  }

  close() {
    this.list.hidden = true;
    this.input.setAttribute("aria-expanded", "false");
    this.input.removeAttribute("aria-activedescendant");
  }

  render() {
    const items = this.found.map((city, index) => {
      const item = element("li", "", city.name, element("small", "", city.country));
      item.id = `city-${index}`;
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", String(index === this.active));
      item.addEventListener("click", () => this.select(city));
      return item;
    });
    const empty = "Такого города нет в списке. Нажмите на нужное место на карте.";
    this.list.replaceChildren(...(items.length ? items : [element("li", "empty", empty)]));
    if (this.active >= 0) this.input.setAttribute("aria-activedescendant", `city-${this.active}`);
    else this.input.removeAttribute("aria-activedescendant");
  }

  press(event) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) {
      event.preventDefault();
      if (this.list.hidden) this.open();
      const count = this.found.length;
      if (count) this.active = (Math.max(this.active, step > 0 ? -1 : 0) + step + count) % count;
      this.render();
    } else if (event.key === "Enter" && this.found[this.active]) {
      this.select(this.found[this.active]);
    } else if (event.key === "Escape") {
      this.close();
    }
  }

  select(city) {
    this.input.value = "";
    this.input.blur();
    this.close();
    this.onSelect(placeOf(city));
  }
}
