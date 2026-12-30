export function whole(value) {
  const rounded = Math.round(value);
  return rounded < 0 ? `−${-rounded}` : String(Math.abs(rounded));
}

export function degrees(value) {
  return `${value >= 0.5 ? "+" : ""}${whole(value)}°`;
}

export function tenths(value) {
  return value.toLocaleString("ru-RU", { maximumFractionDigits: 1 }).replace("-", "−");
}
