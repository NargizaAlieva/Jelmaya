import { gridBounds, outlineMesh } from "./geo.js";
import { paletteRange, rampPixels } from "./palettes.js";

const VERTEX = `#version 300 es
uniform mat4 u_matrix;
in vec2 a_position;
out vec2 v_mercator;
void main() {
  v_mercator = a_position;
  gl_Position = u_matrix * vec4(a_position, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
const float PI = 3.141592653589793;
uniform sampler2D u_data;
uniform sampler2D u_ramp;
uniform vec4 u_bounds;
uniform vec2 u_size;
uniform vec2 u_values;
uniform vec2 u_palette;
uniform bool u_vector;
uniform float u_opacity;
in vec2 v_mercator;
out vec4 color;
void main() {
  float lon = v_mercator.x * 360.0 - 180.0;
  float lat = degrees(2.0 * atan(exp(PI * (1.0 - 2.0 * v_mercator.y))) - PI / 2.0);
  vec2 share = vec2(
    (lon - u_bounds.x) / (u_bounds.y - u_bounds.x),
    (u_bounds.z - lat) / (u_bounds.z - u_bounds.w)
  );
  vec2 texel = (clamp(share, 0.0, 1.0) * (u_size - 1.0) + 0.5) / u_size;
  vec2 raw = mix(vec2(u_values.x), vec2(u_values.y), texture(u_data, texel).rg);
  float value = u_vector ? length(raw) : raw.x;
  float position = clamp((value - u_palette.x) / (u_palette.y - u_palette.x), 0.0, 1.0);
  vec3 shade = texture(u_ramp, vec2((position * 255.0 + 0.5) / 256.0, 0.5)).rgb;
  color = vec4(shade * u_opacity, u_opacity);
}`;

const UNIFORMS = [
  "u_matrix",
  "u_data",
  "u_ramp",
  "u_bounds",
  "u_size",
  "u_values",
  "u_palette",
  "u_vector",
  "u_opacity",
];

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader));
  }
  return shader;
}

function createProgram(gl) {
  const program = gl.createProgram();
  const shaders = [compile(gl, gl.VERTEX_SHADER, VERTEX), compile(gl, gl.FRAGMENT_SHADER, FRAGMENT)];
  shaders.forEach((shader) => gl.attachShader(program, shader));
  gl.bindAttribLocation(program, 0, "a_position");
  gl.linkProgram(program);
  shaders.forEach((shader) => gl.deleteShader(shader));
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program));
  }
  return program;
}

function createTexture(gl) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

export class WeatherLayer {
  constructor(id, outline, opacity = 0.72) {
    this.id = id;
    this.mesh = outlineMesh(outline);
    this.type = "custom";
    this.renderingMode = "2d";
    this.opacity = opacity;
    this.frame = null;
    this.uploaded = null;
  }

  show(frame) {
    this.frame = frame;
    this.map?.triggerRepaint();
  }

  onAdd(map, gl) {
    this.map = map;
    this.program = createProgram(gl);
    this.uniforms = Object.fromEntries(
      UNIFORMS.map((name) => [name, gl.getUniformLocation(this.program, name)]),
    );
    this.data = createTexture(gl);
    this.ramp = createTexture(gl);
    this.positions = gl.createBuffer();
    this.indices = gl.createBuffer();
    this.vertices = gl.createVertexArray();
    gl.bindVertexArray(this.vertices);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.positions);
    gl.bufferData(gl.ARRAY_BUFFER, this.mesh.vertices, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.mesh.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.uploaded = null;
  }

  onRemove(map, gl) {
    gl.deleteProgram(this.program);
    gl.deleteTexture(this.data);
    gl.deleteTexture(this.ramp);
    gl.deleteBuffer(this.positions);
    gl.deleteBuffer(this.indices);
    gl.deleteVertexArray(this.vertices);
    this.map = null;
  }

  upload(gl) {
    const { image, palette } = this.frame;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.bindTexture(gl.TEXTURE_2D, this.data);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.bindTexture(gl.TEXTURE_2D, this.ramp);
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, rampPixels(palette),
    );
    this.uploaded = this.frame;
  }

  render(gl, { defaultProjectionData }) {
    if (!this.frame) return;
    gl.activeTexture(gl.TEXTURE0);
    if (this.uploaded !== this.frame) this.upload(gl);

    const { grid, palette, values, vector } = this.frame;
    const { west, east, north, south } = gridBounds(grid);
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.uniforms.u_matrix, false, defaultProjectionData.mainMatrix);
    gl.uniform1i(this.uniforms.u_data, 0);
    gl.uniform1i(this.uniforms.u_ramp, 1);
    gl.uniform4f(this.uniforms.u_bounds, west, east, north, south);
    gl.uniform2f(this.uniforms.u_size, grid.width, grid.height);
    gl.uniform2f(this.uniforms.u_values, values.min, values.max);
    gl.uniform2f(this.uniforms.u_palette, ...paletteRange(palette));
    gl.uniform1i(this.uniforms.u_vector, vector ? 1 : 0);
    gl.uniform1f(this.uniforms.u_opacity, this.opacity);
    gl.bindTexture(gl.TEXTURE_2D, this.data);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.ramp);
    gl.bindVertexArray(this.vertices);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawElements(gl.TRIANGLES, this.mesh.indices.length, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }
}
