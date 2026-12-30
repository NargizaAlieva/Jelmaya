import { latitudeAt, longitudeAt } from "./geo.js";

export const TRAIL_POINTS = 16;
export const POINT_SIZE = 3;

const PIXELS_PER_METER = 7;
const TRAIL_INTERVAL = 0.045;
const MAX_FRAME = 0.05;
const MIN_LIFE = 2;
const EXTRA_LIFE = 3;
const FADE = 0.5;
const STRIDE = TRAIL_POINTS * POINT_SIZE;

export class Particles {
  constructor(origin, random = Math.random) {
    this.origin = origin;
    this.random = random;
    this.count = 0;
    this.points = new Float32Array(0);
    this.sinceShift = 0;
    this.wind = { u: 0, v: 0 };
  }

  resize(count, view) {
    if (count === this.count) return;
    this.count = count;
    this.points = new Float32Array(count * STRIDE);
    this.age = new Float32Array(count);
    this.life = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      this.spawn(i, view);
      this.age[i] = this.random() * this.life[i];
    }
  }

  spawn(i, view) {
    const x = view.left + this.random() * (view.right - view.left) - this.origin.x;
    const y = view.top + this.random() * (view.bottom - view.top) - this.origin.y;
    const base = i * STRIDE;
    for (let at = base; at < base + STRIDE; at += POINT_SIZE) {
      this.points[at] = x;
      this.points[at + 1] = y;
      this.points[at + 2] = 0;
    }
    this.age[i] = 0;
    this.life[i] = MIN_LIFE + this.random() * EXTRA_LIFE;
  }

  advance(elapsed, view, field) {
    const seconds = Math.min(elapsed, MAX_FRAME);
    const reach = (PIXELS_PER_METER * seconds) / view.worldSize;
    this.sinceShift += seconds;
    const shift = this.sinceShift >= TRAIL_INTERVAL;
    if (shift) this.sinceShift %= TRAIL_INTERVAL;

    const { points, origin, wind } = this;
    for (let i = 0; i < this.count; i += 1) {
      const base = i * STRIDE;
      const x = points[base] + origin.x;
      const y = points[base + 1] + origin.y;
      this.age[i] += seconds;
      const visible = x >= view.left && x <= view.right && y >= view.top && y <= view.bottom;
      if (
        !visible ||
        this.age[i] >= this.life[i] ||
        !field.sample(longitudeAt(x), latitudeAt(y), wind)
      ) {
        this.spawn(i, view);
        continue;
      }
      if (shift) points.copyWithin(base + POINT_SIZE, base, base + STRIDE - POINT_SIZE);
      points[base] = x + wind.u * reach - origin.x;
      points[base + 1] = y - wind.v * reach - origin.y;
      this.fade(i, base);
    }
  }

  fade(i, base) {
    const strength = Math.min(1, this.age[i] / FADE, (this.life[i] - this.age[i]) / FADE);
    for (let k = 0; k < TRAIL_POINTS; k += 1) {
      this.points[base + k * POINT_SIZE + 2] =
        Math.max(0, strength) * (1 - k / (TRAIL_POINTS - 1));
    }
  }
}
