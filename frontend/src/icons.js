const CLOUD = "M17 38a8 8 0 0 1 .6-16 12 12 0 0 1 22.8 2.4A7 7 0 0 1 40 38Z";
const SUN = "M24 13v-5M24 40v-5M13 24H8M40 24h-5M16.2 16.2l-3.5-3.5M35.3 35.3l-3.5-3.5M16.2 31.8l-3.5 3.5M35.3 12.7l-3.5 3.5";
const MOON = "M34 29.5A13 13 0 1 1 20.5 11 10.5 10.5 0 0 0 34 29.5Z";

const SHAPES = {
  clear: `<g class="sun"><circle cx="24" cy="24" r="7"/><path d="${SUN}"/></g>`,
  clearNight: `<path class="moon" d="${MOON}"/>`,
  partly: `<g class="sun" transform="translate(9 -5) scale(.72)"><circle cx="24" cy="24" r="7"/><path d="${SUN}"/></g><path class="cloud" d="${CLOUD}"/>`,
  partlyNight: `<path class="moon" transform="translate(13 -3) scale(.66)" d="${MOON}"/><path class="cloud" d="${CLOUD}"/>`,
  cloudy: `<path class="cloud" d="${CLOUD}"/>`,
  rain: `<path class="cloud" transform="translate(0 -6)" d="${CLOUD}"/><path class="drops" d="M19 37l-2 5M27 37l-2 5M35 37l-2 5"/>`,
  snow: `<path class="cloud" transform="translate(0 -6)" d="${CLOUD}"/><path class="flakes" d="M18 38v.01M27 38v.01M36 38v.01M22.5 43v.01M31.5 43v.01"/>`,
  sleet: `<path class="cloud" transform="translate(0 -6)" d="${CLOUD}"/><path class="drops" d="M19 37l-2 5M35 37l-2 5"/><path class="flakes" d="M27 40v.01"/>`,
};

export function weatherIcon(condition, night = false) {
  const icon = document.createElement("span");
  icon.className = "icon";
  icon.setAttribute("aria-hidden", "true");
  if (condition) {
    const shape = (night && SHAPES[`${condition.kind}Night`]) || SHAPES[condition.kind];
    icon.innerHTML = `<svg viewBox="0 0 48 48">${shape}</svg>`;
  }
  return icon;
}
