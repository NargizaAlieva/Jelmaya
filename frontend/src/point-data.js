export function locatePoint({ grid, block }, lat, lon) {
  const row = Math.round((grid.north - lat) / grid.dy);
  const col = Math.round((lon - grid.west) / grid.dx);
  if (!(row >= 0 && row < grid.height && col >= 0 && col < grid.width)) return null;
  return { row, col, file: `${Math.floor(row / block)}_${Math.floor(col / block)}.bin` };
}

const DETAILS = {
  wind_gust: ["gust", 1],
  precipitation: ["precipitation", 1],
  cloud_cover: ["cloud", 0],
  pressure: ["pressure", 1],
};

function round(value, digits) {
  return Number(value.toFixed(digits));
}

function windOf(u, v) {
  const speed = Math.round(Math.hypot(u, v) * 10) / 10;
  if (speed === 0) return { wind_speed: 0, wind_direction: null };
  const degrees = Math.round(270 - (Math.atan2(v, u) * 180) / Math.PI);
  return { wind_speed: speed, wind_direction: degrees % 360 };
}

export function readForecast(run, { row, col }, buffer) {
  const { grid, block, steps, variables } = run;
  const values = new DataView(buffer);
  const height = Math.min(block, grid.height - Math.floor(row / block) * block);
  const width = Math.min(block, grid.width - Math.floor(col / block) * block);
  const names = Object.keys(variables);
  const value = (name, index) => {
    const cell = (names.indexOf(name) * height + (row % block)) * width + (col % block);
    return values.getInt16((cell * steps.length + index) * 2, true) * variables[name].scale;
  };
  const known = Object.entries(DETAILS).filter(([, [name]]) => name in variables);
  return {
    hours: steps.map((step, index) => ({
      step,
      temperature: Math.round(value("t2m", index) * 10) / 10,
      ...windOf(value("u10", index), value("v10", index)),
      ...Object.fromEntries(
        known.map(([field, [name, digits]]) => [field, round(value(name, index), digits)]),
      ),
    })),
  };
}
