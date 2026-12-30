import { mercatorX, mercatorY, outlineMesh } from "./geo.js";
import { POINT_SIZE, Particles, TRAIL_POINTS } from "./particles.js";
import { createProgram, uniformLocations } from "./webgl.js";

const TILE_SIZE = 512;
const PIXELS_PER_PARTICLE = 260;
const MAX_PARTICLES = 5000;
const LINE_WIDTH = 1.5;

const PROJECT = `
uniform vec2 u_center;
uniform vec2 u_viewport;
uniform float u_world;
vec2 toPixels(vec2 position) {
  return (position - u_center) * u_world;
}
vec4 toClip(vec2 pixels) {
  return vec4(pixels.x / u_viewport.x * 2.0, -pixels.y / u_viewport.y * 2.0, 0.0, 1.0);
}`;

const TRAIL_VERTEX = `#version 300 es
layout(location = 0) in vec3 a_from;
layout(location = 1) in vec3 a_to;
uniform float u_width;
out float v_alpha;
${PROJECT}
void main() {
  vec2 start = toPixels(a_from.xy);
  vec2 end = toPixels(a_to.xy);
  vec2 along = end - start;
  float size = length(along);
  vec2 side = size > 0.0 ? vec2(-along.y, along.x) / size : vec2(0.0);
  float share = float(gl_VertexID / 2);
  float edge = float(gl_VertexID % 2) - 0.5;
  v_alpha = a_from.z;
  gl_Position = toClip(mix(start, end, share) + side * edge * u_width);
}`;

const TRAIL_FRAGMENT = `#version 300 es
precision mediump float;
uniform vec4 u_color;
in float v_alpha;
out vec4 color;
void main() {
  float alpha = u_color.a * v_alpha;
  color = vec4(u_color.rgb * alpha, alpha);
}`;

const REGION_VERTEX = `#version 300 es
layout(location = 0) in vec2 a_position;
${PROJECT}
void main() {
  gl_Position = toClip(toPixels(a_position));
}`;

const REGION_FRAGMENT = `#version 300 es
precision mediump float;
out vec4 color;
void main() {
  color = vec4(0.0);
}`;

const VIEW_UNIFORMS = ["u_center", "u_viewport", "u_world"];

export class ParticleCanvas {
  constructor(map, outline) {
    this.map = map;
    this.mesh = outlineMesh(outline);
    this.origin = { x: this.mesh.vertices[0], y: this.mesh.vertices[1] };
    this.particles = new Particles(this.origin);
    this.field = null;
    this.color = [1, 1, 1, 1];
    this.running = false;
    this.request = null;
    this.draw = this.draw.bind(this);

    this.canvas = document.createElement("canvas");
    this.canvas.className = "particles";
    this.canvas.setAttribute("aria-hidden", "true");
    map.getCanvasContainer().append(this.canvas);
    this.gl = this.canvas.getContext("webgl2", { stencil: true, antialias: true });
    if (!this.gl) return;
    this.setup();
    this.canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      this.cancel();
    });
    this.canvas.addEventListener("webglcontextrestored", () => {
      this.setup();
      this.schedule();
    });
  }

  setup() {
    const { gl } = this;
    this.trail = createProgram(gl, TRAIL_VERTEX, TRAIL_FRAGMENT);
    this.trailUniforms = uniformLocations(gl, this.trail, [...VIEW_UNIFORMS, "u_width", "u_color"]);
    this.region = createProgram(gl, REGION_VERTEX, REGION_FRAGMENT);
    this.regionUniforms = uniformLocations(gl, this.region, VIEW_UNIFORMS);

    this.trailArray = gl.createVertexArray();
    this.trailBuffer = gl.createBuffer();
    gl.bindVertexArray(this.trailArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.trailBuffer);
    const pointBytes = POINT_SIZE * Float32Array.BYTES_PER_ELEMENT;
    [0, 1].forEach((index) => {
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, POINT_SIZE, gl.FLOAT, false, pointBytes, index * pointBytes);
      gl.vertexAttribDivisor(index, 1);
    });

    this.regionArray = gl.createVertexArray();
    gl.bindVertexArray(this.regionArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    const vertices = this.mesh.vertices.map(
      (value, index) => value - (index % 2 ? this.origin.y : this.origin.x),
    );
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.mesh.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.STENCIL_TEST);
  }

  show(field, color) {
    this.field = field;
    this.color = color;
    this.schedule();
  }

  start() {
    this.running = true;
    this.schedule();
  }

  stop() {
    this.running = false;
    this.cancel();
    this.gl?.clear(this.gl.COLOR_BUFFER_BIT);
  }

  schedule() {
    if (!this.gl || !this.running || !this.field || this.request !== null) return;
    this.previous = performance.now();
    this.request = requestAnimationFrame(this.draw);
  }

  cancel() {
    if (this.request !== null) cancelAnimationFrame(this.request);
    this.request = null;
  }

  fitCanvas() {
    const { clientWidth, clientHeight } = this.canvas;
    const ratio = Math.min(window.devicePixelRatio, 2);
    const width = Math.round(clientWidth * ratio);
    const height = Math.round(clientHeight * ratio);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    return { width: clientWidth, height: clientHeight, ratio };
  }

  currentView({ width, height }) {
    const center = this.map.getCenter();
    const worldSize = TILE_SIZE * 2 ** this.map.getZoom();
    const x = mercatorX(center.lng);
    const y = mercatorY(center.lat);
    return {
      x,
      y,
      worldSize,
      left: x - width / 2 / worldSize,
      right: x + width / 2 / worldSize,
      top: y - height / 2 / worldSize,
      bottom: y + height / 2 / worldSize,
    };
  }

  draw(now) {
    this.request = requestAnimationFrame(this.draw);
    const size = this.fitCanvas();
    if (size.width === 0 || size.height === 0) return;
    const view = this.currentView(size);
    const area = size.width * size.height;
    this.particles.resize(Math.min(MAX_PARTICLES, Math.round(area / PIXELS_PER_PARTICLE)), view);
    this.particles.advance(Math.max(0, now - this.previous) / 1000, view, this.field);
    this.previous = now;
    this.paint(view, size);
  }

  setView(uniforms, view, size) {
    const { gl, origin } = this;
    gl.uniform2f(uniforms.u_center, view.x - origin.x, view.y - origin.y);
    gl.uniform2f(uniforms.u_viewport, size.width, size.height);
    gl.uniform1f(uniforms.u_world, view.worldSize);
  }

  paint(view, size) {
    const { gl } = this;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);

    gl.useProgram(this.region);
    this.setView(this.regionUniforms, view, size);
    gl.bindVertexArray(this.regionArray);
    gl.stencilFunc(gl.ALWAYS, 1, 1);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    gl.drawElements(gl.TRIANGLES, this.mesh.indices.length, gl.UNSIGNED_INT, 0);

    gl.useProgram(this.trail);
    this.setView(this.trailUniforms, view, size);
    gl.uniform1f(this.trailUniforms.u_width, LINE_WIDTH);
    gl.uniform4fv(this.trailUniforms.u_color, this.color);
    gl.stencilFunc(gl.EQUAL, 1, 1);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    gl.bindVertexArray(this.trailArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.trailBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.particles.points, gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.particles.count * TRAIL_POINTS - 1);
    gl.bindVertexArray(null);
  }
}
