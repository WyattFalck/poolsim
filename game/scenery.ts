/* Draws the solid surroundings (game/place.ts) and the balls on the other tables, with true distances. */
import barLight from "./assets/light/blue.light?url";
import arenaLight from "./assets/light/green.light?url";
import lakeLight from "./assets/light/ice.light?url";
import { PHYS, type Ball } from "./physics";
import placeSource from "./place.glsl?raw";
import { LAMPS, Mesh, model, unpack } from "./place";
import { Program } from "./program";
import { LANES, PUBS, SIDE_TABLES } from "./rooms";
import type { TableStyle } from "./tables";

type Vec = [number, number, number];
/** shift: how far the picture is moved to the side, by less than a pixel, in the units of lens. */
export interface Camera { eye: Vec; right: Vec; up: Vec; ahead: Vec; lens: number[]; shift?: number[] }
/** A ball on another table: where it is in the room. */
export interface Bead { ball: Ball; y: number }
const LIGHT: Record<TableStyle, string> = { blue: barLight, green: arenaLight, ice: lakeLight }, GAIN: Record<TableStyle, number> = { blue: 3.6, green: 2.6, ice: 1.9 };
/** How brightly each place is lit: the room, and the pool tables under their lamps. */
export const BRIGHT: Record<TableStyle, { room: number; table: number }> = { blue: { room: 0.31, table: 0.68 }, green: { room: 1, table: 1 }, ice: { room: 1, table: 1 } };
const { W, H, R } = PHYS, NEAR = 0.06, FAR = 7000, SIDE = 256;
const VIEW = `uniform vec3 eye, right, up, ahead; uniform vec2 lens, shift;
vec4 seen(vec3 p) { vec3 v = p - eye; float w = dot(v, ahead); return vec4((dot(v, right) - shift.x * w) / lens.x, (dot(v, up) - shift.y * w) / lens.y, w * ${((FAR + NEAR) / (FAR - NEAR)).toFixed(9)} - ${(2 * FAR * NEAR / (FAR - NEAR)).toFixed(9)}, w); }`;
const CORNERS = `in vec3 p; in vec3 n; in uvec2 k; in vec3 l; out vec3 at, normal, light; flat out ivec2 kind; uniform float time, gain; ${VIEW}
void main() {
  at = p; normal = n; kind = ivec2(k); light = l * l * l * 4.0 * gain;
  if (kind.x == 36 && kind.y % 4 != 1) { float i = float(kind.y / 4); at.xy += 0.014 * vec2(sin(time * (0.7 + 0.3 * fract(i * 0.37)) + i), sin(time * 0.6 + i * 1.7)); at.z += 0.004 * sin(time * 1.6 + i); }
  gl_Position = seen(at);
}`;
const BEADS = `in vec3 p; uniform vec4 beads[32]; out vec3 n; flat out int i; ${VIEW}
void main() { i = gl_InstanceID; n = p; gl_Position = seen(beads[i].xyz + p * ${R}); }`;
const BEAD = `precision highp float; precision highp int; precision highp sampler2DArray; in vec3 n; flat in int i; uniform vec4 beads[32]; uniform float key; uniform vec3 axisA[32], axisB[32], axisC[32], eye; uniform sampler2DArray paint; layout(location = 0) out vec4 color;
void main() {
  vec3 m = normalize(n), p = beads[i].xyz + m * ${R}, v = eye - p; float far = length(v); v /= far; vec3 l = vec3(dot(axisA[i], m), dot(axisB[i], m), dot(axisC[i], m));
  vec3 base = textureLod(paint, vec3(atan(l.y, l.x) / 6.2831853, acos(clamp(l.z, -1.0, 1.0)) / 3.14159265, beads[i].w), 2.0).rgb; base *= base; float lit = 0.10 + 0.06 * m.z, y = beads[i].y < 0.5 ? -3.3 : 3.4; vec3 r = reflect(-v, m), shine = vec3(0);
  for (int k = 0; k < 3; k++) { vec3 q = vec3(${LAMPS[0][0].toFixed(4)} + ${(LAMPS[1][0] - LAMPS[0][0]).toFixed(4)} * float(k), y + 0.56, 0.98) - p; float d = length(q); q /= d; lit += 0.62 * q.z * max(0.0, dot(m, q)) / (d * d); shine += vec3(1.0, 0.8, 0.55) * smoothstep(0.984, 0.994, dot(r, q)); }
  vec3 cloth = beads[i].y < 0.5 ? vec3(0.012, 0.150, 0.050) : vec3(0.260, 0.020, 0.022); color = vec4(key * (base * (lit * vec3(1.0, 0.8, 0.55) + cloth * 0.8 * max(0.0, 0.5 - 0.5 * m.z)) + shine * (0.35 + 2.0 * pow(1.0 - max(0.0, dot(m, v)), 5.0))), far);
}`;
/** A dart along x, its point at 0: colour goes by the distance from the point. */
const PINS = `in vec3 p; in vec3 n; uniform vec4 pins[12]; out vec3 m, at; flat out int i; out float d; ${VIEW}
void main() { i = gl_InstanceID; vec4 q = pins[i]; float a = q.w, c = cos(a), s = sin(a); vec3 v = p, w = n; v.yz = mat2(c, s, -s, c) * v.yz; w.yz = mat2(c, s, -s, c) * w.yz; v.z -= 0.10 * v.x * sin(a * 3.0); v.y += 0.08 * v.x * cos(a * 5.0); m = w; d = -p.x; at = q.xyz + v; gl_Position = seen(at); }`;
const PIN = `precision highp float; precision highp int; in vec3 m, at; flat in int i; in float d; uniform vec4 pins[12]; uniform vec3 eye; uniform float dim; layout(location = 0) out vec4 color;
void main() {
  vec3 v = eye - at; float far = length(v); v /= far; vec3 n = normalize(m); if (dot(n, v) < 0.0) n = -n; float side = pins[i].y < 0.6 ? ${LANES[0].toFixed(3)} : ${LANES[1].toFixed(3)};
  vec3 l = vec3(5.38, side, 1.75) - at; l = normalize(l); vec3 flight = i % 2 == 0 ? vec3(0.62, 0.05, 0.04) : vec3(0.05, 0.16, 0.60), base = d < 0.030 ? vec3(0.45) : d < 0.080 ? vec3(0.55, 0.42, 0.16) : d < 0.112 ? vec3(0.03) : flight;
  float shine = d < 0.080 ? pow(max(0.0, dot(reflect(-l, n), v)), 24.0) * 1.2 : 0.0; color = vec4(dim * vec3(1.0, 0.8, 0.55) * (base * (0.55 + 1.6 * max(0.0, dot(n, l))) + shine), far);
}`;
/** A cue left leaning somewhere: a stick of length and thickness 1 along z, from the tip. */
const RODS = `in vec3 p; in vec3 n; uniform vec3 tip, butt; out vec3 m, at; out float d; ${VIEW}
void main() { vec3 w = normalize(butt - tip), u = normalize(cross(w, vec3(0, 1, 0))), v = cross(w, u); d = p.z; at = mix(tip, butt, d) + (u * p.x + v * p.y) * mix(0.0068, 0.0150, d); m = u * n.x + v * n.y + w * n.z; gl_Position = seen(at); }`;
const ROD = `precision highp float; in vec3 m, at; in float d; uniform vec3 eye; uniform float dim; layout(location = 0) out vec4 color;
void main() {
  vec3 v = eye - at; float far = length(v); v /= far; vec3 n = normalize(m), l = normalize(vec3(-2.35, at.y + 0.4, 1.18) - at), k = normalize(vec3(1.12, 0.56, 1.0) - at);
  vec3 base = d < 0.007 ? vec3(0.1, 0.25, 0.4) : d < 0.022 ? vec3(0.7, 0.68, 0.6) : d < 0.50 ? vec3(0.52, 0.34, 0.16) : d < 0.52 ? vec3(0.5, 0.35, 0.1) : vec3(0.09, 0.022, 0.012);
  float shine = pow(max(0.0, dot(reflect(-l, n), v)), 40.0) + pow(max(0.0, dot(reflect(-k, n), v)), 40.0); color = vec4(dim * vec3(1.0, 0.8, 0.55) * (base * (0.30 + 1.1 * max(0.0, dot(n, l)) + 0.9 * max(0.0, dot(n, k))) + 0.5 * shine), far);
}`;
/** Which way each face of a cube of pictures looks: ahead, and its right and up as WebGL lays them out. */
const FACES: [Vec, Vec, Vec][] = [[[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[-1, 0, 0], [0, 0, 1], [0, -1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[0, -1, 0], [1, 0, 0], [0, 0, -1]], [[0, 0, 1], [1, 0, 0], [0, -1, 0]], [[0, 0, -1], [-1, 0, 0], [0, -1, 0]]];
function glows(place: TableStyle): number[][] {
  const warm = [1, 0.8, 0.55], glow = [1, 0.66, 0.34], lamps = (y: number) => LAMPS.map((v) => [v[0], v[1] + y, v[2], 10, ...warm]);
  if (place === "green") return [...lamps(0), ...[0, 1, 2, 3, 4, 5].flatMap((i) => [-1, 1].map((q) => [1.12 - 2.8 + 1.12 * i, 0.56 + q * 2.7, 2.4, 9, 1, 0.93, 0.82]))];
  if (place === "ice") return Array.from({ length: 9 }, (_, i) => { const a = i / 9 * 2 * Math.PI + 0.35; return [1.12 + 8.21 * Math.cos(a), 0.56 + 8.21 * Math.sin(a), 1.15, 5, 1, 0.6, 0.25]; });
  return [...lamps(0), ...SIDE_TABLES.flatMap(lamps), ...[0, 1, 2, 3].map((i) => [-2.35, -1.9 + 1.25 * i, 1.18, 5, ...glow]), ...PUBS.map((p) => [p.x, p.y, 1.12, 5, ...glow]), ...LANES.map((y) => [5.38, y, 1.75, 5, ...glow]), [3.55, 4.78, 0.0, 5, 1, 0.25, 0.4], [-3.6, 3.86, 1.02, 7, 1, 0.12, 0.3], [-2.35, -4.5, 0.98, 6, 1, 0.45, 0.1]];
}

/** The lamps whose light shows in the air: place, strength, colour, which way they shine and how narrowly. The first few hang over tables. */
export function beams(place: TableStyle): number[][] {
  const warm = [1, 0.74, 0.44], down = [0, 0, -1, 0.42], lamps = (y: number, p: number) => LAMPS.map((v) => [v[0], v[1] + y, v[2] - 0.03, p, ...warm, ...down]), round = [0, 0, 1, -2];
  if (place === "green") return [...lamps(0, 1.0), ...[0, 1, 2, 3, 4, 5].flatMap((i) => [-1, 1].map((q) => { const x = 1.12 - 2.8 + 1.12 * i, y = 0.56 + q * 2.7, d = [1.12 + (x - 1.12) * 0.4 - x, 0.56 - y, -2.4], l = Math.hypot(...d); return [x, y, 2.4, 6.5, 1, 0.93, 0.82, ...d.map((v) => v / l), 0.955]; }))];
  if (place === "ice") return Array.from({ length: 9 }, (_, i) => { const a = i / 9 * 2 * Math.PI + 0.35; return [1.12 + 8.21 * Math.cos(a), 0.56 + 8.21 * Math.sin(a), 0.2, 2.2, 1, 0.48, 0.16, ...round]; });
  const tinted = LAMPS.map((v) => [v[0], v[1], v[2] + 0.07, 0.05, 1, 0.42, 0.16, ...round]);       // colour from the stained glass
  return [...lamps(0, 1.0), ...SIDE_TABLES.flatMap((y) => lamps(y, 1.0)), ...tinted, ...PUBS.map((p) => [p.x, p.y, 1.12, 0.30, 1, 0.6, 0.3, ...round]), ...LANES.map((y) => [5.2, y, 1.7, 0.45, 1, 0.68, 0.38, 0.3, 0, -0.954, 0.3]), [-3.6, 3.86, 1.02, 0.35, 1, 0.08, 0.2, ...round], [3.55, 4.78, 0, 0.28, 1, 0.2, 0.35, ...round]];
}

export class Scenery {
  private main: Program; private round: Program; private array: WebGLVertexArrayObject; private ball: WebGLVertexArrayObject; private ballSize = 0;
  private rod: Program; private stick: WebGLVertexArrayObject; private stickSize = 0;
  private pin: Program; private dart: WebGLVertexArrayObject; private dartSize = 0;
  private count = 0; private place: TableStyle | null = null; private pictured = false; private wanted: TableStyle | null = null;
  private many: WebGLFramebuffer; private one: WebGLFramebuffer; private picture: WebGLTexture; private cube: WebGLTexture; private buffers: WebGLRenderbuffer[] = []; private w = 0; private h = 0; private shine: number[][] = [];
  /** Uses picture units 9 (the finished surroundings: colour and distance), 10 (all round, for reflections) and 11. */
  constructor(private gl: WebGL2RenderingContext) {
    this.main = new Program(gl, placeSource, (p) => { gl.uniform1i(p.u("env"), 10); gl.uniform1i(p.u("signs"), 11); gl.uniform1i(p.u("zero"), 0); this.signs(); }, CORNERS, ["p", "n", "k", "l"]);
    this.round = new Program(gl, BEAD, (p) => gl.uniform1i(p.u("paint"), 3), BEADS);
    this.pin = new Program(gl, PIN, () => {}, PINS, ["p", "n"]);
    const q = new Mesh(); q.lathe([0, 0, 0], [[0, 0], [0.0013, 0.004], [0.0013, 0.030], [0.0034, 0.033], [0.0036, 0.078], [0.0022, 0.081], [0.0020, 0.150], [0, 0.150]], 0, 0, 10, false, (v) => [-v[2], v[0], v[1]]);
    for (const [a, b] of [[1, 0], [0, 1]]) for (const s of [-1, 1]) { const o = q.count, n: Vec = [0, b, a]; for (const [x, r] of [[0.112, 0], [0.122, 0.019], [0.146, 0.019], [0.152, 0]]) q.vertex([-x, a * s * r, b * s * r], n, 0); q.idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    this.dart = gl.createVertexArray(); gl.bindVertexArray(this.dart); this.input(0, Float32Array.from(q.p), 3, gl.FLOAT, false); this.input(1, Float32Array.from(q.n), 3, gl.FLOAT, false); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, Uint16Array.from(q.idx), gl.STATIC_DRAW); this.dartSize = q.idx.length; gl.bindVertexArray(null);
    this.rod = new Program(gl, ROD, () => {}, RODS, ["p", "n"]); const o = new Mesh(); o.lathe([0, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], 0, 0, 12, false, (v) => [v[0], v[1], v[2]]);
    this.stick = gl.createVertexArray(); gl.bindVertexArray(this.stick); this.input(0, Float32Array.from(o.p), 3, gl.FLOAT, false); this.input(1, Float32Array.from(o.n), 3, gl.FLOAT, false); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, Uint16Array.from(o.idx), gl.STATIC_DRAW); this.stickSize = o.idx.length; gl.bindVertexArray(null);
    this.array = gl.createVertexArray(); this.ball = gl.createVertexArray(); this.many = gl.createFramebuffer(); this.one = gl.createFramebuffer(); this.buffers = [gl.createRenderbuffer(), gl.createRenderbuffer()];
    const g = new Mesh(); g.ball([0, 0, 0], 1, 0, 0, 18); gl.bindVertexArray(this.ball); this.input(0, Float32Array.from(g.p), 3, gl.FLOAT, false); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, Uint16Array.from(g.idx), gl.STATIC_DRAW); this.ballSize = g.idx.length; gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE9); this.picture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.picture); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 1, 1, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.activeTexture(gl.TEXTURE10); this.cube = gl.createTexture(); gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.cube); gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 7, gl.RGBA16F, SIDE, SIDE); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }
  private input(i: number, data: BufferSource, size: number, type: number, fraction: boolean, whole = false) {
    const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(i);
    if (whole) gl.vertexAttribIPointer(i, size, type, 0, 0); else gl.vertexAttribPointer(i, size, type, fraction, 0, 0); return b;
  }
  /** The lettering in the arena, one line a row. */
  private signs() {
    const c = document.createElement("canvas"), x = c.getContext("2d")!, gl = this.gl; c.width = 2048; c.height = 1024; x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = "#fff";
    ["POOLSIM OPEN", "WORLD CUE TOUR", "POOLSIM OPEN", "TABLE 1  \u2022  LIVE"].forEach((w, i) => { x.font = `800 ${i === 3 ? 130 : 190}px "Barlow Semi Condensed", Arial, sans-serif`; x.fillText(w, 1024, 256 * i + 138); });
    gl.activeTexture(gl.TEXTURE11); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
  }
  private freed: WebGLBuffer[] = [];
  /** Change to this place; the old one is shown until the new one is there. */
  async use(place: TableStyle) {
    if (this.wanted === place) return; this.wanted = place;
    const packed = await fetch(LIGHT[place]), light = unpack(new Uint8Array(await new Response(packed.body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()));
    if (this.wanted !== place) return;
    const { mesh: g } = model(place), gl = this.gl; if (light.length !== g.count * 4) throw new Error(`light for ${place} is out of date: see README.md`);
    gl.bindVertexArray(this.array); for (const b of this.freed) gl.deleteBuffer(b); const e = gl.createBuffer(), n = Int8Array.from({ length: g.count * 4 }, (_, i) => i % 4 === 3 ? 0 : Math.round(127 * g.n[(i >> 2) * 3 + i % 4]));
    this.freed = [this.input(0, Float32Array.from(g.p), 3, gl.FLOAT, false), this.input(1, n, 4, gl.BYTE, true), this.input(2, Uint16Array.from(g.m), 2, gl.UNSIGNED_SHORT, false, true), this.input(3, light, 4, gl.UNSIGNED_BYTE, true), e];
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, Uint32Array.from(g.idx), gl.STATIC_DRAW); gl.bindVertexArray(null);
    this.count = g.idx.length; this.place = place; this.pictured = false; this.shine = glows(place);
  }
  get ready() { return this.main.ready && this.round.ready && this.pin.ready && this.rod.ready && this.count > 0; }

  private paint(c: Camera, h: number, time: number, mirror: number, feet: number[], beads: Bead[], darts: Vec[], leaning: [Vec, Vec] | null) {
    const gl = this.gl, f = this.main, dots = beads.slice(0, 32).flatMap(({ ball: b, y }) => [b.x, b.y + y, R, b.id]); gl.useProgram(f.p);
    for (const k of ["eye", "right", "up", "ahead"] as const) gl.uniform3fv(f.u(k), c[k]); gl.uniform2f(f.u("lens"), c.lens[0], c.lens[1]); gl.uniform2fv(f.u("shift"), c.shift ?? [0, 0]);
    gl.uniform1f(f.u("time"), time); gl.uniform1f(f.u("dim"), BRIGHT[this.place!].room); gl.uniform1f(f.u("key"), BRIGHT[this.place!].table); gl.uniform1f(f.u("fine"), 2 * c.lens[1] / h); gl.uniform1f(f.u("gain"), GAIN[this.place!]); gl.uniform1f(f.u("mirror"), mirror);
    gl.uniform1i(f.u("feet"), Math.min(40, feet.length / 4)); if (feet.length) gl.uniform4fv(f.u("foot"), feet.slice(0, 160)); gl.uniform1i(f.u("beadCount"), dots.length / 4); if (dots.length) gl.uniform4fv(f.u("beads"), dots);
    gl.uniform1i(f.u("glows"), this.shine.length); gl.uniform4fv(f.u("glow"), this.shine.flatMap((v) => v.slice(0, 4))); gl.uniform3fv(f.u("hue"), this.shine.flatMap((v) => v.slice(4)));
    gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 9000); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.bindVertexArray(this.array); gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0);
    if (dots.length) {
      const b = this.round; gl.useProgram(b.p); for (const k of ["eye", "right", "up", "ahead"] as const) gl.uniform3fv(b.u(k), c[k]); gl.uniform2f(b.u("lens"), c.lens[0], c.lens[1]); gl.uniform1f(b.u("key"), BRIGHT[this.place!].table); gl.uniform2fv(b.u("shift"), c.shift ?? [0, 0]); gl.uniform4fv(b.u("beads"), dots);
      ["axisA", "axisB", "axisC"].forEach((n, i) => gl.uniform3fv(b.u(n), beads.slice(0, 32).flatMap(({ ball }) => ball.m.slice(i * 3, i * 3 + 3)))); gl.bindVertexArray(this.ball); gl.drawElementsInstanced(gl.TRIANGLES, this.ballSize, gl.UNSIGNED_SHORT, 0, dots.length / 4);
    }
    if (leaning) {
      const b = this.rod; gl.useProgram(b.p); for (const k of ["eye", "right", "up", "ahead"] as const) gl.uniform3fv(b.u(k), c[k]); gl.uniform2f(b.u("lens"), c.lens[0], c.lens[1]); gl.uniform2fv(b.u("shift"), c.shift ?? [0, 0]); gl.uniform1f(b.u("dim"), BRIGHT[this.place!].room);
      gl.uniform3fv(b.u("tip"), leaning[0]); gl.uniform3fv(b.u("butt"), leaning[1]); gl.bindVertexArray(this.stick); gl.drawElements(gl.TRIANGLES, this.stickSize, gl.UNSIGNED_SHORT, 0);
    }
    if (darts.length) {
      const b = this.pin; gl.useProgram(b.p); for (const k of ["eye", "right", "up", "ahead"] as const) gl.uniform3fv(b.u(k), c[k]); gl.uniform2f(b.u("lens"), c.lens[0], c.lens[1]); gl.uniform2fv(b.u("shift"), c.shift ?? [0, 0]); gl.uniform1f(b.u("dim"), BRIGHT[this.place!].room);
      gl.uniform4fv(b.u("pins"), darts.slice(0, 12).flatMap((v) => [...v, 1 + (v[1] * 7) % 1])); gl.bindVertexArray(this.dart); gl.drawElementsInstanced(gl.TRIANGLES, this.dartSize, gl.UNSIGNED_SHORT, 0, Math.min(12, darts.length));
    }
    gl.bindVertexArray(null); gl.disable(gl.DEPTH_TEST);
  }
  /** One picture all round, from over the table, for things to reflect. */
  private look(time: number) {
    const gl = this.gl, f = gl.createFramebuffer(), depth = gl.createRenderbuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, SIDE, SIDE); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth); gl.viewport(0, 0, SIDE, SIDE); gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);       // not to be read while it is drawn
    FACES.forEach(([ahead, right, up], i) => { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, this.cube, 0); this.paint({ eye: [W / 2, H / 2, 0.45], ahead, right, up, lens: [1, 1] }, SIDE, time, 0, [], [], [], null); });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f); gl.deleteRenderbuffer(depth); gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.cube); gl.generateMipmap(gl.TEXTURE_CUBE_MAP); this.pictured = true;
  }
  /** Draw it all into picture unit 9. feet: where shoes are, four numbers each. smooth: samples a pixel. */
  draw(c: Camera, w: number, h: number, time: number, feet: number[], beads: Bead[], darts: Vec[], leaning: [Vec, Vec] | null, smooth: number) {
    if (!this.ready) return;
    const gl = this.gl; if (!this.pictured) this.look(time);
    const key = w * 8 + smooth; if (this.w !== key || this.h !== h) {
      this.w = key; this.h = h; gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, this.picture); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null); gl.bindFramebuffer(gl.FRAMEBUFFER, this.one); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.picture, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.many); this.buffers.forEach((b, i) => { gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, smooth, i ? gl.DEPTH_COMPONENT24 : gl.RGBA16F, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, i ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, b); });
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.many); gl.viewport(0, 0, w, h); this.paint(c, h, time, 1, feet, beads, darts, leaning);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.many); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.one); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
}
