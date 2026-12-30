import { CITIES } from "./cities.js";

const EARTH_KM = 6371;
const SAME_PLACE_KM = 8;
const MAX_RESULTS = 6;

function plain(text) {
  return text.toLowerCase().replaceAll("ё", "е").replace(/[\s-]+/g, "");
}

export function searchCities(text) {
  const query = plain(text);
  if (!query) return CITIES.slice(0, MAX_RESULTS);
  const rank = ({ name, aliases }) => {
    if (plain(name).startsWith(query)) return 0;
    if (aliases.split(" ").some((alias) => plain(alias).startsWith(query))) return 1;
    return plain(name).includes(query) ? 2 : 3;
  };
  return CITIES.map((city) => [rank(city), city])
    .filter(([order]) => order < 3)
    .sort(([first], [second]) => first - second)
    .slice(0, MAX_RESULTS)
    .map(([, city]) => city);
}

export function distanceKm(first, second) {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const height = Math.sin(radians(second.lat - first.lat) / 2) ** 2;
  const width = Math.sin(radians(second.lon - first.lon) / 2) ** 2;
  const share = Math.cos(radians(first.lat)) * Math.cos(radians(second.lat));
  return 2 * EARTH_KM * Math.asin(Math.sqrt(height + share * width));
}

export function describePlace(lat, lon) {
  const spot = { lat, lon };
  const [distance, city] = CITIES.map((item) => [distanceKm(spot, item), item]).reduce(
    (best, item) => (item[0] < best[0] ? item : best),
  );
  if (distance <= SAME_PLACE_KM) return { ...spot, name: city.name, detail: city.country };
  return { ...spot, name: "Точка на карте", detail: `${Math.round(distance)} км от г. ${city.name}` };
}

export function placeOf({ lat, lon, name, country }) {
  return { lat, lon, name, detail: country };
}
