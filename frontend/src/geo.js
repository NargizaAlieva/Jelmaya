import earcut, { flatten } from "earcut";

export function mercatorX(lon) {
  return (lon + 180) / 360;
}

export function mercatorY(lat) {
  const radians = (lat * Math.PI) / 180;
  return 0.5 - Math.log(Math.tan(Math.PI / 4 + radians / 2)) / (2 * Math.PI);
}

export function longitudeAt(x) {
  return x * 360 - 180;
}

export function latitudeAt(y) {
  return (Math.atan(Math.exp(Math.PI * (1 - 2 * y))) * 360) / Math.PI - 90;
}

export function gridBounds(grid) {
  return {
    west: grid.west,
    east: grid.west + (grid.width - 1) * grid.dx,
    north: grid.north,
    south: grid.north - (grid.height - 1) * grid.dy,
  };
}

export function outlineMesh(outline) {
  const vertices = [];
  const indices = [];
  for (const polygon of outline.coordinates) {
    const offset = vertices.length / 2;
    const projected = polygon.map((ring) =>
      ring.map(([lon, lat]) => [mercatorX(lon), mercatorY(lat)]),
    );
    const flat = flatten(projected);
    for (const value of flat.vertices) vertices.push(value);
    for (const index of earcut(flat.vertices, flat.holes)) indices.push(index + offset);
  }
  return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices) };
}

export function isInside(outline, lon, lat) {
  let inside = false;
  for (const ring of outline.coordinates.flat()) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const [x1, y1] = ring[i];
      const [x2, y2] = ring[j];
      if (y1 > lat !== y2 > lat && lon < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) inside = !inside;
    }
  }
  return inside;
}

const COMPASS = ["С", "СВ", "В", "ЮВ", "Ю", "ЮЗ", "З", "СЗ"];

export function compassPoint(degrees) {
  return COMPASS[Math.round(degrees / 45) % 8];
}
