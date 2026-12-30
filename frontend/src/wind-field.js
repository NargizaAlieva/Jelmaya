import { gridBounds } from "./geo.js";

export class WindField {
  constructor(pixels, grid, range) {
    this.pixels = pixels;
    this.grid = grid;
    this.min = range.min;
    this.scale = (range.max - range.min) / 255;
    this.bounds = gridBounds(grid);
  }

  sample(lon, lat, target) {
    const { west, east, north, south } = this.bounds;
    if (!(lon >= west && lon <= east && lat >= south && lat <= north)) return false;
    const { width, height, dx, dy } = this.grid;
    const x = (lon - west) / dx;
    const y = (north - lat) / dy;
    const col = Math.min(Math.floor(x), width - 2);
    const row = Math.min(Math.floor(y), height - 2);
    const right = x - col;
    const down = y - row;
    const top = (row * width + col) * 4;
    const bottom = top + width * 4;
    const { pixels, min, scale } = this;
    const blend = (channel) =>
      (pixels[top + channel] * (1 - right) + pixels[top + 4 + channel] * right) * (1 - down) +
      (pixels[bottom + channel] * (1 - right) + pixels[bottom + 4 + channel] * right) * down;
    target.u = min + blend(0) * scale;
    target.v = min + blend(1) * scale;
    return true;
  }
}

const fields = new WeakMap();

export function windFieldFrom(image, grid, range) {
  if (!fields.has(image)) {
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    fields.set(image, new WindField(data, grid, range));
  }
  return fields.get(image);
}
