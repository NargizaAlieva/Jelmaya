const WHITE_TRAILS = [1, 1, 1, 0.9];
const DARK_TRAILS = [0.16, 0.24, 0.34, 0.28];

const SPEED = {
  unit: "м/с",
  trails: WHITE_TRAILS,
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
};

export const PALETTES = {
  wind: { ...SPEED, title: "Скорость ветра" },
  gust: { ...SPEED, title: "Порывы ветра" },
  temperature: {
    title: "Температура",
    unit: "°C",
    trails: WHITE_TRAILS,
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
  precipitation: {
    title: "Осадки",
    unit: "мм/3 ч",
    trails: DARK_TRAILS,
    ticks: [0, 2, 5, 10],
    stops: [
      [0, "#b9c6d366"],
      [0.1, "#b9c6d366"],
      [0.5, "#6cc3ea"],
      [2, "#2f8ad6"],
      [5, "#2a52be"],
      [10, "#6a3fb5"],
      [20, "#b0308f"],
    ],
  },
  cloud: {
    title: "Облачность",
    unit: "%",
    trails: WHITE_TRAILS,
    ticks: [0, 25, 50, 75],
    stops: [
      [0, "#6fb4e8"],
      [50, "#9aabbb"],
      [100, "#5f6b78"],
    ],
  },
  pressure: {
    title: "Давление",
    unit: "гПа",
    trails: WHITE_TRAILS,
    ticks: [980, 1000, 1020, 1040],
    stops: [
      [980, "#5e3c99"],
      [1000, "#3b7fc4"],
      [1013, "#6fbfa8"],
      [1025, "#d9c845"],
      [1040, "#e07b39"],
      [1060, "#a8323a"],
    ],
  },
};

export function paletteRange(palette) {
  return [palette.stops[0][0], palette.stops.at(-1)[0]];
}

function parseHex(hex) {
  return [1, 3, 5, 7].map((start) => parseInt(hex.slice(start, start + 2) || "ff", 16));
}

export function shadeAt(palette, value) {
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

export function colorAt(palette, value) {
  const [red, green, blue, alpha] = shadeAt(palette, value);
  return [red, green, blue].map((channel) => Math.round(255 + ((channel - 255) * alpha) / 255));
}

export function rampPixels(palette, size = 256) {
  const [low, high] = paletteRange(palette);
  const pixels = new Uint8Array(size * 4);
  for (let i = 0; i < size; i += 1) {
    pixels.set(shadeAt(palette, low + ((high - low) * i) / (size - 1)), i * 4);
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
