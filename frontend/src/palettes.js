export const PALETTES = {
  wind: {
    title: "Ветер",
    unit: "м/с",
    ticks: [0, 5, 10, 20, 30],
    stops: [
      [0, "#6b8fc9"],
      [3, "#4fb3bf"],
      [6, "#57b86b"],
      [10, "#d9c845"],
      [15, "#e8893a"],
      [20, "#d64545"],
      [30, "#9b3fa0"],
    ],
  },
  temperature: {
    title: "Температура",
    unit: "°C",
    ticks: [-40, -20, 0, 20, 40],
    stops: [
      [-40, "#5e3c99"],
      [-25, "#3b5fc0"],
      [-10, "#4fa3d9"],
      [0, "#a9dbe0"],
      [10, "#8fcf7a"],
      [20, "#f1dc5a"],
      [30, "#ee8a3a"],
      [40, "#c9302c"],
      [50, "#7a1020"],
    ],
  },
};

export function paletteRange(palette) {
  return [palette.stops[0][0], palette.stops.at(-1)[0]];
}

function parseHex(hex) {
  return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
}

export function colorAt(palette, value) {
  const { stops } = palette;
  if (value <= stops[0][0]) return parseHex(stops[0][1]);
  const upper = stops.findIndex(([limit]) => value <= limit);
  if (upper === -1) return parseHex(stops.at(-1)[1]);
  const [low, lowHex] = stops[upper - 1];
  const [high, highHex] = stops[upper];
  const share = (value - low) / (high - low);
  const from = parseHex(lowHex);
  const to = parseHex(highHex);
  return from.map((channel, i) => Math.round(channel + (to[i] - channel) * share));
}

export function rampPixels(palette, size = 256) {
  const [low, high] = paletteRange(palette);
  const pixels = new Uint8Array(size * 4);
  for (let i = 0; i < size; i += 1) {
    const color = colorAt(palette, low + ((high - low) * i) / (size - 1));
    pixels.set([...color, 255], i * 4);
  }
  return pixels;
}

export function cssGradient(palette) {
  const [low, high] = paletteRange(palette);
  const parts = palette.stops.map(
    ([value, hex]) => `${hex} ${(((value - low) / (high - low)) * 100).toFixed(1)}%`,
  );
  return `linear-gradient(to right, ${parts.join(", ")})`;
}

export function textColorOn([red, green, blue]) {
  const linear = [red, green, blue].map((channel) => {
    const share = channel / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  return luminance > 0.179 ? "#000000" : "#ffffff";
}
