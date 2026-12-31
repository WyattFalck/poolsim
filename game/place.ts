/*
 * The three places as solid models: the bar, the arena and the frozen lake. Every vertex has a material, drawn by
 * game/place.glsl, and its light, worked out once by art/bake.ts with real shadows and bounced light.
 * Metres; x and y as in game/physics.ts, z up, z = 0 on the cloth. The player's own table is drawn by game/eye.glsl.
 */
import { CUSHIONS, PHYS, POCKETS } from "./physics";
import { LANES, ORDER_SEATS as BAR_SEATS, PUBS, PUB_SEATS, SIDE_TABLES } from "./rooms";
import type { TableStyle } from "./tables";

type V3 = [number, number, number];
const { W, H, RAIL: D } = PHYS, F = -0.8, TAU = 2 * Math.PI;
export const M = {
  CLOTH: 1, CUSHION: 2, RAIL: 3, CUP: 5, PLANKS: 6, SHADE: 8, LAMP: 9, WALL: 10, PANEL: 11, COUNTER: 12, SHELF: 13, STRIP: 14, GLASS: 15, LABEL: 16, SEAT: 17, METAL: 18, GLOBE: 19,
  NEON: 20, ROOF: 21, CUE: 22, BASE: 23, DART: 24, SLATE: 25, FRAME: 26, PICTURE: 27, DRINK: 28, JUKE: 29, GLOW: 30, DOOR: 31, EXIT: 32, CARPET: 33, BOARD: 34, STEP: 35, CROWD: 36, SCREEN: 37,
  CHAIR: 38, SNOW: 40, SKY: 41, PINE: 42, ROCK: 43, ICE: 44, LOG: 45, WINDOW: 46, BLACK: 47, SPOT: 48, RED: 49, HIDDEN: 50, MAT: 51, FLAME: 52,
} as const;
export const LAMPS: V3[] = [0.18, 0.5, 0.82].map((k) => [W * k, H * 0.5, 0.98]);
export const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

/** Turns a model's own right, up and out into places in the room. */
type Frame = (v: V3) => V3;
export class Mesh {
  p: number[] = []; n: number[] = []; m: number[] = []; idx: number[] = [];
  get count() { return this.p.length / 3; }
  vertex(p: V3, n: V3, m: number, id = 0) { this.p.push(...p); this.n.push(...n); this.m.push(m, id); return this.count - 1; }
  /** A flat sheet from o along u and v, facing u × v turned towards n, cut into pieces no longer than step. */
  sheet(o: V3, u: V3, v: V3, n: V3, m: number, id = 0, step = 0.25) {
    const a = Math.max(1, Math.min(140, Math.ceil(Math.hypot(...u) / step))), b = Math.max(1, Math.min(140, Math.ceil(Math.hypot(...v) / step))), at = this.count;
    for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) this.vertex([0, 1, 2].map((k) => o[k] + u[k] * i / a + v[k] * j / b) as V3, n, m, id);
    for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const q = at + j * (a + 1) + i; this.idx.push(q, q + 1, q + a + 2, q, q + a + 2, q + a + 1); }
  }
  /** skip: faces nobody sees, of x X y Y z Z (lower and upper). */
  box(lo: V3, hi: V3, m: number, id = 0, step = 0.3, skip = "", f: Frame = (v) => v) {
    const s = [0, 1, 2].map((k) => hi[k] - lo[k]), o = f([0, 0, 0]), dir = (v: V3): V3 => { const q = f(v); return [q[0] - o[0], q[1] - o[1], q[2] - o[2]]; };
    for (let k = 0; k < 3; k++) for (const up of [0, 1]) {
      if (skip.includes("xXyYzZ"[k * 2 + up])) continue;
      const a = (k + 1) % 3, b = (k + 2) % 3, c = [...lo] as V3, u: V3 = [0, 0, 0], v: V3 = [0, 0, 0], n: V3 = [0, 0, 0];
      if (up) c[k] = hi[k]; u[a] = s[a]; v[b] = s[b]; n[k] = up ? 1 : -1;
      this.sheet(f(c), dir(u), dir(v), dir(n), m, id, step);
    }
  }
  /** A box with its edges planed off, e wide, so that they catch the light as real ones do. */
  block(lo: V3, hi: V3, e: number, m: number, id = 0, step = 0.3, skip = "", f: Frame = (v) => v) {
    const o = f([0, 0, 0]), dir = (v: V3): V3 => { const q = f(v); return [q[0] - o[0], q[1] - o[1], q[2] - o[2]]; }, end = (k: number, up: number) => up ? hi[k] : lo[k], gone = (k: number, up: number) => skip.includes("xXyYzZ"[k * 2 + up]), r = Math.SQRT1_2;
    for (let k = 0; k < 3; k++) {
      const a = (k + 1) % 3, b = (k + 2) % 3;
      for (const up of [0, 1]) { if (gone(k, up)) continue; const c: V3 = [0, 0, 0], u: V3 = [0, 0, 0], v: V3 = [0, 0, 0], n: V3 = [0, 0, 0]; c[k] = end(k, up); c[a] = lo[a] + e; c[b] = lo[b] + e; u[a] = hi[a] - lo[a] - 2 * e; v[b] = hi[b] - lo[b] - 2 * e; n[k] = up ? 1 : -1; this.sheet(f(c), dir(u), dir(v), dir(n), m, id, step); }
      for (const p of [0, 1]) for (const q of [0, 1]) {                   // the edge running along k, between the faces of a and b
        if (gone(a, p) || gone(b, q)) continue; const sa = p ? 1 : -1, sb = q ? 1 : -1, c: V3 = [0, 0, 0], u: V3 = [0, 0, 0], v: V3 = [0, 0, 0], n: V3 = [0, 0, 0];
        c[k] = lo[k] + e; c[a] = end(a, p); c[b] = end(b, q) - sb * e; u[k] = hi[k] - lo[k] - 2 * e; v[a] = -sa * e; v[b] = sb * e; n[a] = sa * r; n[b] = sb * r; this.sheet(f(c), dir(u), dir(v), dir(n), m, id, step);
      }
    }
  }
  /** Turned round the up axis from a list of radii and heights. Corners stay sharp unless smooth. */
  lathe(c: V3, line: [number, number][], m: number, id = 0, seg = 16, smooth = false, f: Frame = (v) => [c[0] + v[0], c[1] + v[1], c[2] + v[2]]) {
    const o = f([0, 0, 0]), dir = (v: V3): V3 => { const q = f(v); return [q[0] - o[0], q[1] - o[1], q[2] - o[2]]; };
    const slope = line.slice(1).map(([r, z], i) => { const a = r - line[i][0], b = z - line[i][1], l = Math.hypot(a, b) || 1; return [b / l, -a / l]; });
    for (let i = 0; i + 1 < line.length; i++) {
      const at = this.count;
      for (const e of [0, 1]) for (let k = 0; k <= seg; k++) {
        const a = k / seg * TAU, [r, z] = line[i + e], q = smooth ? slope[Math.max(0, i + e - 1)] : slope[i], w = smooth ? slope[Math.min(slope.length - 1, i + e)] : slope[i], n0 = q[0] + w[0], n1 = q[1] + w[1], l = Math.hypot(n0, n1) || 1;
        this.vertex(f([r * Math.cos(a), r * Math.sin(a), z]), dir([n0 / l * Math.cos(a), n0 / l * Math.sin(a), n1 / l]), m, id);
      }
      for (let k = 0; k < seg; k++) this.idx.push(at + k, at + k + 1, at + seg + 2 + k, at + k, at + seg + 2 + k, at + seg + 1 + k);
    }
  }
  /** A solid cylinder from z0 to z1. */
  drum(x: number, y: number, z0: number, z1: number, r: number, m: number, id = 0, seg = 16) { this.lathe([x, y, 0], [[0, z0], [r * 0.97, z0], [r, z0 + r * 0.03], [r, z1 - r * 0.03], [r * 0.97, z1], [0, z1]], m, id, seg); }
  ball(c: V3, r: number | V3, m: number, id = 0, seg = 14) {
    const s = typeof r === "number" ? [r, r, r] : r, rows = Math.ceil(seg / 2), at = this.count;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) { const a = j / rows * Math.PI, b = i / seg * TAU, n: V3 = [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)], k = Math.hypot(n[0] / s[0], n[1] / s[1], n[2] / s[2]); this.vertex([c[0] + n[0] * s[0], c[1] + n[1] * s[1], c[2] + n[2] * s[2]], [n[0] / s[0] / k, n[1] / s[1] / k, n[2] / s[2] / k], m, id); }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const q = at + j * (seg + 1) + i; this.idx.push(q, q + 1, q + seg + 2, q, q + seg + 2, q + seg + 1); }
  }
  /** A round bar through these places. r may change along it. */
  tube(line: V3[], r: number | ((k: number) => number), m: number, id = 0, seg = 8, closed = false) {
    const n = line.length, at = this.count, all = closed ? n + 1 : n;
    for (let i = 0; i < all; i++) {
      const a = line[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = line[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], c = line[i % n];
      let t: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l = Math.hypot(...t) || 1; t = [t[0] / l, t[1] / l, t[2] / l];
      const h: V3 = Math.abs(t[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], u0: V3 = [t[1] * h[2] - t[2] * h[1], t[2] * h[0] - t[0] * h[2], t[0] * h[1] - t[1] * h[0]], q = Math.hypot(...u0), u: V3 = [u0[0] / q, u0[1] / q, u0[2] / q];
      const v: V3 = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]], w = typeof r === "number" ? r : r(i / (n - 1));
      for (let k = 0; k <= seg; k++) { const e = k / seg * TAU, x: V3 = [0, 1, 2].map((j) => u[j] * Math.cos(e) + v[j] * Math.sin(e)) as V3; this.vertex([c[0] + x[0] * w, c[1] + x[1] * w, c[2] + x[2] * w], x, m, id); }
    }
    for (let i = 0; i + 1 < all; i++) for (let k = 0; k < seg; k++) { const q = at + i * (seg + 1) + k; this.idx.push(q, q + 1, q + seg + 2, q, q + seg + 2, q + seg + 1); }
  }
}
/** Something on a wall: right and up as you look at it, and out into the room. */
const onWall = (o: V3, right: V3, out: V3): Frame => (v) => [o[0] + right[0] * v[0] + out[0] * v[2], o[1] + right[1] * v[0] + out[1] * v[2], o[2] + v[1]];
const ring = (n: number, f: (a: number) => V3): V3[] => Array.from({ length: n }, (_, i) => f(i / n * TAU));

/* A pool table --------------------------------------------------------- */
function rounded(grow: number, r: number): [number, number][] {
  const a = W / 2 + grow, b = H / 2 + grow, out: [number, number][] = [];
  for (let q = 0; q < 4; q++) {
    const sx = q === 0 || q === 3 ? 1 : -1, sy = q < 2 ? 1 : -1;
    for (let k = 0; k <= 5; k++) { const t = (q + k / 5) * Math.PI / 2; out.push([W / 2 + sx * (a - r) + r * Math.cos(t), H / 2 + sy * (b - r) + r * Math.sin(t)]); }
    const n = q % 2 ? 6 : 12, end = out[out.length - 1], next: [number, number] = q === 0 ? [W / 2 - (a - r), end[1]] : q === 1 ? [end[0], H / 2 - (b - r)] : q === 2 ? [W / 2 + (a - r), end[1]] : [end[0], H / 2 + (b - r)];
    for (let k = 1; k < n; k++) out.push([end[0] + (next[0] - end[0]) * k / n, end[1] + (next[1] - end[1]) * k / n]);
  }
  return out;
}
function wall(g: Mesh, line: [number, number][], z0: number, z1: number, y: number, m: number, id: number) {
  const n = line.length;
  for (let i = 0; i < n; i++) {
    const a = line[i], b = line[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l;
    g.sheet([a[0], a[1] + y, z0], [b[0] - a[0], b[1] - a[1], 0], [0, 0, z1 - z0], [nx, ny, 0], m, id, 0.3);
  }
}
function table(g: Mesh, y: number, id: number) {
  const outer = rounded(0.14, 0.075), n = outer.length, inner = outer.map(([a, b]): [number, number] => [Math.max(-D, Math.min(W + D, a)), Math.max(-D, Math.min(H + D, b))]);
  for (let i = 0; i < n; i++) {                                                    // the rails' top; pockets are cut out where it is drawn
    const at = g.count, a = [outer[i], outer[(i + 1) % n], inner[(i + 1) % n], inner[i]];
    for (const [k, v] of a.entries()) g.vertex([v[0], v[1] + y, k < 2 ? 0.044 : 0.046], [0, 0, 1], M.RAIL, id); g.idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  wall(g, outer, -0.03, 0.044, y, M.RAIL, id); wall(g, rounded(0.12, 0.055), -0.24, -0.03, y, M.BASE, id); wall(g, rounded(0.128, 0.06), -0.075, -0.06, y, M.METAL, id);
  g.box([-0.12, y - 0.12, -0.24], [W + 0.12, y + H + 0.12, -0.235], M.BASE, id, 0.3, "xXyYZ");
  g.sheet([-D, y - D, 0], [W + 2 * D, 0, 0], [0, H + 2 * D, 0], [0, 0, 1], M.CLOTH, id, 0.055);
  for (const q of CUSHIONS) {
    const c = [q.reduce((s, v) => s + v[0], 0) / 4, q.reduce((s, v) => s + v[1], 0) / 4], long = Math.abs(q[1][0] - q[2][0]) > Math.abs(q[1][1] - q[2][1]), nx = long ? 0 : c[0] < W / 2 ? 1 : -1, ny = long ? (c[1] < H / 2 ? 1 : -1) : 0;
    const strip = (a: V3, b: V3, u: V3, v: V3, normal: V3) => { for (let i = 0; i < 8; i++) { const mix = (p: V3, q: V3, t: number): V3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t + y, p[2] + (q[2] - p[2]) * t], at = g.count; for (const v3 of [mix(a, b, i / 8), mix(a, b, (i + 1) / 8), mix(u, v, (i + 1) / 8), mix(u, v, i / 8)]) g.vertex(v3, normal, M.CUSHION, id); g.idx.push(at, at + 1, at + 2, at, at + 2, at + 3); } };
    const lift = (v: readonly number[], z: number, back = 0): V3 => [v[0] - nx * back, v[1] - ny * back, z];
    strip(lift(q[0], 0.0435), lift(q[3], 0.0435), lift(q[1], 0.035), lift(q[2], 0.035), [nx * 0.17, ny * 0.17, 0.98]);
    strip(lift(q[1], 0.035), lift(q[2], 0.035), lift(q[1], 0, 0.022), lift(q[2], 0, 0.022), [nx * 0.85, ny * 0.85, -0.53]);
    for (const [a, b] of [[0, 1], [2, 3]]) { const at = g.count, ex = long ? Math.sign(q[a][0] - c[0]) : 0, ey = long ? 0 : Math.sign(q[a][1] - c[1]); for (const v of [lift(q[a], 0), lift(q[b], 0), lift(q[b], a ? 0.0435 : 0.035), lift(q[a], a ? 0.035 : 0.0435)]) g.vertex([v[0], v[1] + y, v[2]], [ex, ey, 0], M.CUSHION, id); g.idx.push(at, at + 1, at + 2, at, at + 2, at + 3); }
  }
  POCKETS.forEach((p, i) => { const r = i % 3 === 1 ? 0.056 : 0.066, x = i % 3 === 0 ? -0.02 : i % 3 === 2 ? W + 0.02 : W / 2, v = i % 3 === 1 ? (i < 3 ? -0.04 : H + 0.04) : i < 3 ? -0.02 : H + 0.02; void p;
    g.lathe([x, v + y, 0], [[r, 0.047], [r, -0.10], [r * 0.6, -0.17], [0, -0.18]], M.CUP, id, 16); g.lathe([x, v + y, 0], [[r + 0.018, 0.0462], [r + 0.016, 0.0495], [r, 0.0495], [r, 0.044]], M.BLACK, 1, 20); });
  for (const sx of [0.12, W - 0.12]) for (const sy of [0.08, H - 0.08]) {
    g.block([sx - 0.066, y + sy - 0.066, F + 0.07], [sx + 0.066, y + sy + 0.066, -0.24], 0.007, M.BASE, id, 0.15, "zZ"); g.block([sx - 0.088, y + sy - 0.088, F + 0.022], [sx + 0.088, y + sy + 0.088, F + 0.085], 0.006, M.BASE, id, 0.2, "z"); g.block([sx - 0.092, y + sy - 0.092, -0.32], [sx + 0.092, y + sy + 0.092, -0.23], 0.006, M.BASE, id, 0.2, "Z");
    g.block([sx - 0.091, y + sy - 0.091, F], [sx + 0.091, y + sy + 0.091, F + 0.022], 0.003, M.METAL, 0, 0.2, "z");
  }
  if (!id) return;                                                                  // the player's own table is only a shadow here
  for (const far of [0, 1]) {
    const s = far ? 1 : -1, v = far ? y + H + 0.12 : y - 0.12, u = far ? W + 0.12 : -0.12, long = (W + 0.10) / 4, short = (H + 0.10) / 2;
    for (let i = 0; i < 4; i++) g.block([-0.05 + i * long + 0.003, Math.min(v, v + s * 0.008), -0.222], [-0.05 + (i + 1) * long - 0.003, Math.max(v, v + s * 0.008), -0.086], 0.0025, M.BASE, id, 0.15, far ? "y" : "Y");
    for (let i = 0; i < 2; i++) g.block([Math.min(u, u + s * 0.008), y - 0.05 + i * short + 0.003, -0.222], [Math.max(u, u + s * 0.008), y - 0.05 + (i + 1) * short - 0.003, -0.086], 0.0025, M.BASE, id, 0.15, far ? "x" : "X");
  }
  const near = id === 1 ? 1 : -1, face = id === 1 ? y + H + 0.128 : y - 0.128, on: Frame = (v) => [0.55 + v[0] * -near, face + near * v[2], -0.155 + v[1]];
  g.block([-0.13, -0.052, 0], [0.13, 0.052, 0.007], 0.002, M.METAL, 2, 0.1, "z", on); for (let i = 0; i < 4; i++) { g.block([-0.105 + i * 0.056, -0.03, 0.007], [-0.063 + i * 0.056, 0.035, 0.016], 0.002, M.METAL, 2, 0.1, "z", on); g.box([-0.087 + i * 0.056, -0.012, 0.016], [-0.081 + i * 0.056, 0.022, 0.0165], M.BLACK, 0, 0.1, "z", on); }
  for (const a of [-0.122, 0.122]) for (const b of [-0.044, 0.044]) g.ball(on([a, b, 0.007]), 0.0045, M.METAL, 2, 6);
  g.block([W + 0.127, y + 0.30, -0.205], [W + 0.137, y + 0.82, -0.10], 0.003, M.METAL, 2, 0.1, "x"); g.box([W + 0.137, y + 0.315, -0.192], [W + 0.1375, y + 0.805, -0.113], M.BLACK, 0, 0.1, "x");
}
/** Three stained-glass shades on a brass bar, hung from the ceiling on chains, as over the tables of any old bar. */
function lamps(g: Mesh, y: number, top: number) {
  const v = H / 2 + y, bar = 1.29, x0 = LAMPS[0][0] - 0.16, x1 = LAMPS[2][0] + 0.16;
  for (const [x, , z] of LAMPS) {
    const c: V3 = [x, v, z], line: [number, number][] = [[0.200, 0], [0.200, 0.035], [0.190, 0.056], [0.170, 0.084], [0.140, 0.113], [0.102, 0.139], [0.066, 0.156], [0.040, 0.165]];
    g.lathe(c, line, M.SHADE, 2, 40, true); g.lathe(c, line.map(([r, h]): [number, number] => [r - 0.004, h - 0.001]).reverse(), M.SHADE, 1, 28, true); g.lathe(c, [[0, 0.019], [0.13, 0.019], [0.13, 0.011], [0, 0.011]], M.LAMP, 0, 20);
    for (const [h, r, w] of [[0, 0.201, 0.0042], [0.035, 0.2015, 0.0030]]) g.tube(ring(40, (a) => [x + r * Math.cos(a), v + r * Math.sin(a), z + h]), w, M.METAL, 0, 6, true);
    g.lathe([x, v, z + 0.160], [[0.050, 0], [0.052, 0.010], [0.034, 0.020], [0.026, 0.045], [0.034, 0.052], [0.012, 0.064], [0.010, 0.10]], M.METAL, 0, 20, true); g.drum(x, v, z + 0.25, bar, 0.010, M.METAL, 0, 10); g.lathe([x, v, bar], [[0, -0.028], [0.024, -0.020], [0.028, 0], [0.024, 0.020], [0, 0.028]], M.METAL, 0, 16, true);
  }
  g.tube([[x0, v, bar], [x1, v, bar]], 0.0135, M.METAL, 0, 12);
  for (const [x, s] of [[x0, -1], [x1, 1]]) { g.ball([x, v, bar], 0.026, M.METAL, 0, 12); g.tube(Array.from({ length: 15 }, (_, k): V3 => { const a = k / 14 * 4.6, r = 0.075 * (1 - 0.72 * k / 14); return [x - s * (0.10 - r * Math.cos(a)), v, bar + 0.078 - r * Math.cos(a) * 0.2 - 0.075 + r * Math.sin(a) + 0.01]; }), 0.0055, M.METAL, 0, 7); }
  for (const x of [LAMPS[0][0] + 0.18, LAMPS[2][0] - 0.18]) {
    if (top > 3) { g.drum(x, v, bar, top, 0.005, M.METAL, 0, 8); continue; }
    const n = Math.floor((top - bar) / 0.043); for (let k = 0; k < n; k++) g.tube(ring(10, (a) => { const w = 0.012 * Math.cos(a), h = bar + 0.026 + k * 0.043 + 0.0275 * Math.sin(a); return k % 2 ? [x + w, v, h] : [x, v + w, h]; }), 0.0036, M.METAL, 0, 5, true); g.lathe([x, v, top], [[0.055, 0], [0.05, -0.012], [0.02, -0.022], [0, -0.024]], M.METAL, 0, 18, true);
  }
}

/** Plain green shades, as over the tournament table. */
function plainLamps(g: Mesh, y: number, top: number) {
  for (const [x, v, z] of LAMPS) {
    const c: V3 = [x, v + y, z], line = [0, 0.15, 0.35, 0.6, 0.85, 1].map((t): [number, number] => [0.185 + (0.035 - 0.185) * t ** 0.8, t * 0.13]);
    g.lathe(c, line, M.SHADE, 0, 22, true); g.lathe(c, line.map(([r, h]): [number, number] => [r - 0.004, h - 0.001]).reverse(), M.SHADE, 1, 22, true);
    g.lathe(c, [[0, 0.019], [0.13, 0.019], [0.13, 0.011], [0, 0.011]], M.LAMP, 0, 20); g.drum(x, v + y, z + 0.12, z + 0.18, 0.03, M.METAL); g.drum(x, v + y, z + 0.18, top, 0.004, M.BLACK, 0, 6);
  }
  if (top < 3) { g.tube([[LAMPS[0][0] - 0.2, H / 2 + y, 1.62], [LAMPS[2][0] + 0.2, H / 2 + y, 1.62]], 0.014, M.METAL, 0, 10); for (const e of [LAMPS[0][0] - 0.2, LAMPS[2][0] + 0.2]) g.ball([e, H / 2 + y, 1.62], 0.024, M.METAL, 0, 10); }
}

/* The bar -------------------------------------------------------------- */
const BACK = -3.7, RIGHT = 6, Y0 = -4.6, Y1 = 5.4, CEIL = 2.3;
function stool(g: Mesh, x: number, y: number) {
  g.lathe([x, y, 0], [[0, -0.015], [0.165, -0.015], [0.177, 0], [0.18, 0.02], [0.172, 0.042], [0.14, 0.055], [0, 0.058]], M.SEAT, 0, 20, true); g.lathe([x, y, 0], [[0.15, -0.04], [0.181, -0.036], [0.181, -0.014], [0.15, -0.012]], M.METAL, 0, 20);
  g.drum(x, y, F, -0.02, 0.022, M.METAL, 0, 10); g.lathe([x, y, F], [[0.2, 0], [0.198, 0.012], [0.12, 0.03], [0.022, 0.05]], M.METAL, 0, 20, true); g.tube(ring(18, (a) => [x + 0.15 * Math.cos(a), y + 0.15 * Math.sin(a), -0.5]), 0.011, M.METAL, 0, 7, true);
  for (let k = 0; k < 3; k++) { const a = k * TAU / 3; g.tube([[x, y, -0.5], [x + 0.15 * Math.cos(a), y + 0.15 * Math.sin(a), -0.5]], 0.007, M.METAL, 0, 6); }
}
export function glass(g: Mesh, x: number, y: number, z: number, full = 0.105) {
  g.lathe([x, y, z], [[0, 0.004], [0.029, 0.004], [0.034, full]], M.DRINK, 0, 14); g.lathe([x, y, z], [[0.034, full], [0.0345, full + 0.02], [0, full + 0.024]], M.DRINK, 1, 14, true); g.lathe([x, y, z], [[0.031, 0], [0.038, 0.145]], M.GLASS, 900, 14);
}
function bar(g: Mesh) {
  g.sheet([BACK, Y0, F], [RIGHT - BACK, 0, 0], [0, Y1 - Y0, 0], [0, 0, 1], M.PLANKS, 0, 0.075); g.sheet([BACK, Y0, CEIL], [RIGHT - BACK, 0, 0], [0, Y1 - Y0, 0], [0, 0, -1], M.ROOF, 0, 0.3);
  const up: V3 = [0, 0, CEIL - F], long: V3 = [RIGHT - BACK, 0, 0], deep: V3 = [0, Y1 - Y0, 0];
  g.sheet([BACK, Y0, F], long, up, [0, 1, 0], M.WALL, 0, 0.12); g.sheet([BACK, Y1, F], long, up, [0, -1, 0], M.WALL, 0, 0.12); g.sheet([BACK, Y0, F], deep, up, [1, 0, 0], M.WALL, 1, 0.12); g.sheet([RIGHT, Y0, F], deep, up, [-1, 0, 0], M.WALL, 0, 0.12);
  // panelling stands out from the brick, with a rail along its top and a skirting board
  const along = (f: Frame, l: number) => { g.block([0, -0.03, 0], [l, 0.09, 0.05], 0.007, M.COUNTER, 1, 0.15, "z", f); g.block([0, F, 0], [l, F + 0.13, 0.03], 0.006, M.COUNTER, 1, 0.15, "z", f); for (let x = 0.1; x < l; x += 0.62) g.box([x, F + 0.13, 0], [x + 0.07, -0.03, 0.022], M.PANEL, 3, 0.2, "zyY", f); };
  const south = onWall([BACK, Y0, 0], [1, 0, 0], [0, 1, 0]), north = onWall([RIGHT, Y1, 0], [-1, 0, 0], [0, -1, 0]), east = onWall([RIGHT, Y0, 0], [0, 1, 0], [-1, 0, 0]);
  along(south, RIGHT - BACK); along(north, RIGHT - BACK); along(east, Y1 - Y0);
  for (let y = Y0 + 0.75; y < Y1; y += 1.42) g.box([BACK, y - 0.09, CEIL - 0.2], [RIGHT, y + 0.09, CEIL], M.BASE, 9, 0.25, "xXZ");       // beams
  for (const x of [-1.3, 2.4]) g.box([x - 0.11, Y0, CEIL - 0.26], [x + 0.11, Y1, CEIL], M.BASE, 9, 0.25, "yYZ");
  // the counter, its brass rail and taps
  g.box([-2.59, -3, F], [-2.11, 3.8, 0.26], M.PANEL, 0, 0.12, "zZ"); g.lathe([0, 0, 0], [[0, 0], [0, 0]], M.METAL, 0, 3); for (let y = -2.94; y < 3.7; y += 0.62) { g.block([-2.11, y, F + 0.16], [-2.090, y + 0.5, F + 0.2], 0.005, M.COUNTER, 1, 0.2, "x"); g.block([-2.11, y, 0.12], [-2.090, y + 0.5, 0.16], 0.005, M.COUNTER, 1, 0.2, "x"); for (const e of [y, y + 0.46]) g.block([-2.11, e, F + 0.2], [-2.090, e + 0.04, 0.12], 0.005, M.COUNTER, 1, 0.2, "x"); g.block([-2.11, y + 0.075, F + 0.235], [-2.096, y + 0.425, 0.085], 0.010, M.PANEL, 3, 0.15, "x"); }
  g.block([-2.67, -3.1, 0.26], [-1.99, 3.9, 0.315], 0.009, M.COUNTER, 0, 0.1); g.tube([[-1.93, -3, -0.62], [-1.93, 0.4, -0.62], [-1.93, 3.8, -0.62]], 0.02, M.METAL, 0, 10); for (let y = -2.9; y < 3.8; y += 1.1) g.tube([[-1.93, y, -0.62], [-1.93, y, F]], 0.012, M.METAL, 0, 6);
  for (const y of [-0.62, 1.42]) { g.drum(-2.42, y, 0.315, 0.60, 0.028, M.METAL, 0, 14); g.tube([[-2.42, y - 0.24, 0.60], [-2.42, y + 0.24, 0.60]], 0.032, M.METAL, 0, 12); for (const k of [-1, 0, 1]) { g.tube([[-2.42, y + k * 0.17, 0.60], [-2.35, y + k * 0.17, 0.585], [-2.33, y + k * 0.17, 0.53]], 0.009, M.METAL, 0, 7); g.lathe([-2.42, y + k * 0.17, 0.63], [[0.009, 0], [0.017, 0.05], [0.014, 0.13], [0, 0.14]], M.RED, k + 1, 8, true); } }
  for (const y of [-2.3, -1.45, 0.55, 2.35, 3.1]) { g.lathe([-2.2, y, 0.315], [[0.045, 0], [0.045, 0.004], [0, 0.004]], M.LABEL, 3, 14); glass(g, -2.2, y, 0.319); }
  // shelves of bottles against the wall
  const B = BACK + 0.16; g.box([BACK, -2.2, F], [BACK + 0.36, 3.3, 0.12], M.PANEL, 5, 0.15, "xz"); g.box([BACK, -2.2, -0.1], [BACK + 0.0, 3.3, 1.5], M.BLACK, 0, 0.3, "xyYzZ"); g.sheet([BACK + 0.012, -2.1, 0.12], [0, 5.3, 0], [0, 0, 1.3], [1, 0, 0], M.SHELF, 1, 0.09);
  for (let i = 0; i < 3; i++) {
    const z = 0.20 + 0.44 * i; g.box([BACK, -2.07, z - 0.014], [B + 0.15, 3.17, z + 0.014], M.SHELF, 0, 0.09, "x"); g.box([BACK + 0.012, -2.0, z + 0.016], [BACK + 0.03, 3.1, z + 0.028], M.STRIP, 0, 0.5, "x");
    for (let n = -23; n < 23; n++) {
      const k = n + 91 * i, t = hash(k), h = 0.25 + 0.10 * t, r = 0.030 + 0.012 * hash(n * 7.7 + i * 5), x = B + 0.02 + 0.05 * (hash(n * 3.1 + i) - 0.5), y = 0.55 + (n + 0.5) * 0.112; if (hash(k * 3.7) < 0.08) continue;
      const c: V3 = [x, y, z + 0.014], id = k + 400; g.lathe(c, [[0, 0], [r, 0.002], [r, h * 0.56], [r * 0.75, h * 0.66], [0.0125, h * 0.76], [0.0125, h * 0.92]], M.GLASS, id, 10, true); g.lathe(c, [[0.0145, h * 0.9], [0.0145, h], [0, h]], M.METAL, 1, 8);
      g.lathe(c, [[r + 0.001, h * 0.16], [r + 0.001, h * 0.46]], M.LABEL, id, 10);
    }
  }
  for (const y of [-2.13, 3.23]) g.box([BACK, y - 0.06, 0.1], [BACK + 0.34, y + 0.06, 1.42], M.PANEL, 6, 0.15, "xzZ"); g.box([BACK, -2.25, 1.40], [BACK + 0.42, 3.35, 1.52], M.COUNTER, 1, 0.15, "x"); g.box([BACK, -2.3, 1.52], [BACK + 0.47, 3.4, 1.56], M.COUNTER, 1, 0.2, "x");
  for (const s of BAR_SEATS) stool(g, s.x, s.y); for (const s of PUB_SEATS) stool(g, s.x, s.y);
  const globe = (x: number, y: number, z: number, top: number) => { g.ball([x, y, z], 0.075, M.GLOBE, 0, 18); g.drum(x, y, z + 0.066, z + 0.13, 0.024, M.METAL, 0, 12); g.drum(x, y, z + 0.13, top, 0.004, M.BLACK, 0, 6); };
  for (let i = 0; i < 4; i++) globe(-2.35, -1.9 + 1.25 * i, 1.18, CEIL);
  for (const [i, p] of PUBS.entries()) {
    g.lathe([p.x, p.y, 0], [[0, 0.252], [0.35, 0.252], [0.36, 0.262], [0.36, 0.278], [0.35, 0.288], [0, 0.288]], M.COUNTER, 2, 28); g.drum(p.x, p.y, F, 0.252, 0.035, M.METAL, 0, 14); g.lathe([p.x, p.y, F], [[0.26, 0], [0.258, 0.018], [0.14, 0.04], [0.035, 0.07]], M.METAL, 0, 24, true); globe(p.x, p.y, 1.12, CEIL);
    for (let k = 0; k < 2; k++) { const a = 1 + i + k * 2.4, x = p.x + 0.17 * Math.cos(a), y = p.y + 0.17 * Math.sin(a); g.lathe([x, y, 0.288], [[0.045, 0], [0.045, 0.004], [0, 0.004]], M.LABEL, 3, 14); glass(g, x, y, 0.292, k ? 0.105 : 0.05); }
    g.drum(p.x - 0.05, p.y + 0.02, 0.288, 0.35, 0.03, M.BLACK, 0, 12); 
  }
  // the darts wall
  for (const [i, y] of LANES.entries()) {
    const f = onWall([RIGHT, y, 0.93], [0, 1, 0], [-1, 0, 0]), face: Frame = (v) => [RIGHT - v[2], y + v[0], 0.93 + v[1]];
    g.box([-0.52, -0.60, 0], [0.52, 0.60, 0.028], M.PANEL, 7, 0.1, "z", f); g.lathe([0, 0, 0], [[0.335, 0.028], [0.335, 0.06], [0.325, 0.068], [0.2255, 0.068]], M.SEAT, 2, 32, false, face); g.lathe([0, 0, 0], [[0.2255, 0.066], [0.2255, 0.082]], M.BLACK, 0, 32, false, face);
    for (let k = 0; k < 4; k++) g.lathe([0, 0, 0], [[0.2255 * (1 - k / 4), 0.082], [0.2255 * (1 - (k + 1) / 4), 0.082]], M.DART, i, 32, false, face);
    g.tube([[RIGHT, y, 1.80], [RIGHT - 0.35, y, 1.84], [RIGHT - 0.62, y, 1.80]], 0.008, M.METAL, 0, 7); g.ball([RIGHT - 0.62, y, 1.75], 0.045, M.GLOBE, 0, 14); g.lathe([RIGHT - 0.62, y, 1.755], [[0.085, 0], [0.05, 0.05], [0.018, 0.07]], M.SHADE, 0, 16, true);
    g.box([RIGHT - 2.4, y - 0.32, F], [RIGHT, y + 0.32, F + 0.007], M.MAT, 0, 0.12, "zX"); g.box([RIGHT - 2.42, y - 0.32, F], [RIGHT - 2.37, y + 0.32, F + 0.02], M.METAL, 0, 0.3, "z");
  }
  const framed = (f: Frame, hw: number, hh: number, m: number, id: number) => { g.block([-hw - 0.035, -hh - 0.035, 0], [hw + 0.035, -hh, 0.03], 0.008, M.FRAME, 0, 0.3, "z", f); g.block([-hw - 0.035, hh, 0], [hw + 0.035, hh + 0.035, 0.03], 0.008, M.FRAME, 0, 0.3, "z", f); for (const s of [-hw - 0.035, hw]) g.block([s, -hh, 0], [s + 0.035, hh, 0.03], 0.008, M.FRAME, 0, 0.3, "zyY", f); g.box([-hw, -hh, 0], [hw, hh, 0.012], m, id, 0.1, "zxXyY", f); };
  framed(onWall([RIGHT, 0.6, 0.98], [0, 1, 0], [-1, 0, 0]), 0.26, 0.37, M.SLATE, 0); for (let i = 0; i < 2; i++) framed(onWall([RIGHT, 3.3 + 0.95 * i, 0.95], [0, 1, 0], [-1, 0, 0]), 0.28, 0.38, M.PICTURE, 6 + i);
  const d = onWall([RIGHT, -3.35, 0.28], [0, 1, 0], [-1, 0, 0]); g.box([-0.54, -1.08, 0], [-0.45, 1.09, 0.06], M.FRAME, 0, 0.3, "zy", d); g.box([0.45, -1.08, 0], [0.54, 1.09, 0.06], M.FRAME, 0, 0.3, "zy", d); g.box([-0.45, 1.04, 0], [0.45, 1.09, 0.06], M.FRAME, 0, 0.3, "zxX", d);
  g.box([-0.45, -1.08, 0], [0.45, 1.04, 0.052], M.DOOR, 0, 0.12, "zy", d); g.ball([RIGHT - 0.09, -2.97, 0.20], 0.032, M.METAL, 0, 12); g.box([-0.19, 1.195, 0], [0.19, 1.365, 0.06], M.EXIT, 0, 0.1, "z", d);
  // racks of cues, prints, and a neon rack of balls
  for (const low of [true, false]) {
    const w = (x: number, z: number) => low ? onWall([x, Y0, z], [1, 0, 0], [0, 1, 0]) : onWall([x, Y1, z], [-1, 0, 0], [0, -1, 0]), f = w(low ? 3.05 : -0.75, 0.55);
    g.box([-0.5, 0.55, 0], [0.5, 0.69, 0.05], M.COUNTER, 1, 0.2, "z", f); g.box([-0.5, -0.71, 0], [0.5, -0.61, 0.11], M.COUNTER, 1, 0.2, "z", f); g.box([-0.46, -0.6, 0], [0.46, 0.6, 0.012], M.PANEL, 8, 0.1, "z", f);
    for (let k = -3; k < 4; k++) { if (k === (low ? 1 : -2)) continue; g.tube([-0.60, 0, 0.3, 0.55, 0.82].map((z) => f([k * 0.115, z, 0.075])), (t) => 0.0145 - 0.0085 * t, M.CUE, k + 3, 8); }
    for (let i = 0; i < 3; i++) framed(w((low ? -0.55 : 0.75) + 1.05 * i, 0.98), i === 1 ? 0.42 : 0.27, i === 1 ? 0.30 : 0.36, M.PICTURE, i + (low ? 0 : 3));
  }
  const n = onWall([-2.35, Y0, 0.98], [1, 0, 0], [0, 1, 0]), tri: V3[] = []; for (let k = 0; k < 3; k++) for (let j = 0; j < 8; j++) { const a = Math.PI / 2 + (k + j / 8) * TAU / 3, m = Math.PI / 2 + (k + 0.5) * TAU / 3, r = 0.2 / Math.cos(a - m); tri.push(n([r * Math.cos(a), r * Math.sin(a) - 0.02, 0.05])); }
  g.tube(tri, 0.011, M.NEON, 2, 8, true); for (const [x, y] of [[0, 0.085], [-0.075, -0.06], [0.075, -0.06]]) g.tube(ring(16, (a) => n([x + 0.05 * Math.cos(a), y + 0.05 * Math.sin(a), 0.05])), 0.008, M.NEON, 3, 7, true);
  const e = (v: V3): V3 => [BACK + 0.06, 4.18 + v[0], 1.02 + v[1]]; g.tube(ring(24, (a) => e([0.135 * Math.cos(a), 0.155 + 0.135 * Math.sin(a), 0])), 0.013, M.NEON, 0, 8, true); g.tube(ring(28, (a) => e([0.17 * Math.cos(a), -0.165 + 0.17 * Math.sin(a), 0])), 0.013, M.NEON, 0, 8, true); g.tube(ring(48, (a) => e([0.47 * Math.cos(a), 0.47 * Math.sin(a), 0])), 0.011, M.NEON, 1, 8, true);
  // the jukebox: an arched case with a lit arch, a list of songs and a grille
  const j = onWall([3.55, Y1, F], [-1, 0, 0], [0, -1, 0]), arch = (r: number, bottom: number, z: number): V3[] => [[-r, bottom, z], [-r, 0.6, z], ...Array.from({ length: 17 }, (_, i): V3 => { const a = Math.PI - i / 16 * Math.PI; return [r * Math.cos(a), 1.08 + r * Math.sin(a), z]; }), [r, 0.6, z], [r, bottom, z]];
  const out = arch(0.39, 0, 0.06), front = arch(0.39, 0, 0.6), nx = (i: number): V3 => { const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l, 0]; }, o0 = j([0, 0, 0]), dj = (v: V3): V3 => { const q = j(v); return [q[0] - o0[0], q[1] - o0[1], q[2] - o0[2]]; };
  for (let i = 0; i + 1 < out.length; i++) { const at = g.count; for (const [v, k] of [[out[i], i], [out[i + 1], i + 1], [front[i + 1], i + 1], [front[i], i]] as const) g.vertex(j(v), dj(nx(k)), M.JUKE, 0); g.idx.push(at, at + 1, at + 2, at, at + 2, at + 3); }
  const hub = g.vertex(j([0, 0.7, 0.6]), dj([0, 0, 1]), M.JUKE, 0), rim = front.map((v) => g.vertex(j(v), dj([0, 0, 1]), M.JUKE, 0)); for (let i = 0; i < rim.length; i++) g.idx.push(hub, rim[i], rim[(i + 1) % rim.length]);
  g.tube(arch(0.335, 0.3, 0.6).map(j), 0.022, M.GLOW, 0, 8); g.box([-0.24, 0.92, 0.6], [0.24, 1.24, 0.615], M.GLOW, 1, 0.1, "z", j); g.box([-0.25, 0.42, 0.6], [0.25, 0.82, 0.618], M.BLACK, 2, 0.1, "z", j); for (let k = 0; k < 9; k++) g.box([-0.22, 0.45 + k * 0.04, 0.6], [0.22, 0.458 + k * 0.04, 0.626], M.METAL, 0, 0.3, "z", j);
  SIDE_TABLES.forEach((y, i) => { table(g, y, i + 1); lamps(g, y, CEIL); });
  lamps(g, 0, CEIL);
}

/* The arena ------------------------------------------------------------- */
const MID: V3 = [W / 2, H / 2, F], PIT = [3.9, 3.2];
/** Someone in the crowd, sitting, built round where their hips are. */
function sitter(g: Mesh, f: Frame, id: number) {
  const k = hash(id * 5.1), lean = 0.08 * (hash(id * 3.3) - 0.5), s = 0.94 + 0.12 * hash(id * 7.9), T = (v: V3): V3 => f([v[0] * s, v[1] * s, v[2]]), tube = (l: V3[], r: number | ((k: number) => number), part: number, seg = 6) => g.tube(l.map(T), r, M.CROWD, id * 4 + part, seg);
  tube([[0, 0.40, 0.02], [0, 0.46, 0.02], [lean * 0.4, 0.62, 0], [lean * 0.8, 0.82, 0.01], [lean, 0.94, 0.02], [lean, 1.0, 0.03]], (t) => [0.13, 0.165, 0.155, 0.175, 0.13, 0.05][Math.round(t * 5)], 0, 9);
  for (const q of [-1, 1]) {
    const hand: V3 = hash(id * 2.3 + q) < 0.5 ? [q * 0.04, 0.60 + 0.05 * k, 0.34] : [q * 0.12, 0.54, 0.36];
    tube([[lean + q * 0.17, 0.92, 0.02], [q * 0.23, 0.68, 0.06], hand], (t) => 0.055 - 0.02 * t, 0); g.ball(T([hand[0], hand[1], hand[2] + 0.03]), 0.04, M.CROWD, id * 4 + 2, 6);
    tube([[q * 0.09, 0.47, 0.02], [q * 0.12, 0.49, 0.42], [q * 0.12, 0.42, 0.47], [q * 0.12, 0.06, 0.42]], (t) => 0.085 - 0.03 * t, 1); g.ball(T([q * 0.12, 0.04, 0.48]), [0.07, 0.07, 0.045], M.CROWD, id * 4 + 1, 6);
  }
  tube([[lean, 0.96, 0.02], [lean, 1.09, 0.04]], 0.05, 2); const h = T([lean, 1.17 + 0.04 * k, 0.05]); g.ball(h, [0.085, 0.085, 0.115], M.CROWD, id * 4 + 2, 9);
  for (const q of [-1, 1]) g.ball(T([lean + q * 0.031, 1.188 + 0.04 * k, 0.126]), 0.011, M.CROWD, id * 4 + 3, 4);
  g.ball(T([lean, 1.160 + 0.04 * k, 0.136]), [0.014, 0.014, 0.022], M.CROWD, id * 4 + 2, 5);
  const back = T([lean, 1.225 + 0.04 * k, 0.018]); g.ball(back, [0.098, 0.098, 0.098], M.CROWD, id * 4 + 3, 10); if (hash(id * 8.3) < 0.35) tube([[lean, 1.2 + 0.04 * k, -0.02], [lean, 1.0, -0.05]], 0.08, 3);
}
function arena(g: Mesh) {
  g.sheet([MID[0] - PIT[0], MID[1] - PIT[1], F], [2 * PIT[0], 0, 0], [0, 2 * PIT[1], 0], [0, 0, 1], M.CARPET, 0, 0.1);
  const sides: { f: Frame; half: number }[] = [
    { f: (v) => [MID[0] + PIT[0] + v[2], MID[1] + v[0], F + v[1]], half: PIT[1] }, { f: (v) => [MID[0] - PIT[0] - v[2], MID[1] - v[0], F + v[1]], half: PIT[1] },
    { f: (v) => [MID[0] - v[0], MID[1] + PIT[1] + v[2], F + v[1]], half: PIT[0] }, { f: (v) => [MID[0] + v[0], MID[1] - PIT[1] - v[2], F + v[1]], half: PIT[0] }];
  for (const [s, { f, half }] of sides.entries()) {
    g.box([-half - 0.05, 0, -0.05], [half + 0.05, 0.72, 0.05], M.BOARD, s, 0.2, "y", f); g.box([-half - 0.05, 0.72, -0.07], [half + 0.05, 0.745, 0.07], M.METAL, 2, 0.4, "", f); g.sheet(f([-half - 0.9, 0.0, 0.05]), sub(f([half + 0.9, 0, 0.05]), f([-half - 0.9, 0, 0.05])), sub(f([0, 0, 0.9]), f([0, 0, 0.05])), [0, 0, 1], M.STEP, 0, 0.3);
    for (let r = 0; r < 4; r++) {
      const z = 0.9 + 0.95 * r, y = 0.2 + 0.38 * r, wide = half + z; g.box([-wide - 0.95, 0, z], [wide + 0.95, y, z + 0.95], M.STEP, 0, 0.3, "xXyZ", f); g.box([-0.4, y - 0.02, z - 0.006], [0.4, y, z], M.STRIP, 1, 0.4, "Z", f);
      for (let n = -9; n < 9; n++) {
        const u = (n + 0.5) * 0.58; if (Math.abs(u) > half + 0.3 + 0.5 * r || Math.abs(u) < 0.45) continue;
        const k = 1 + n + 9 + 20 * r + 80 * s, t: Frame = (v) => f([u + v[0], y + v[1], z + 0.56 - v[2]]);
        g.box([-0.24, 0.37, -0.2], [0.24, 0.43, 0.22], M.CHAIR, 0, 0.5, "", t); g.box([-0.24, 0.40, -0.27], [0.24, 0.88, -0.2], M.CHAIR, 0, 0.5, "", t); for (const q of [-0.2, 0.2]) g.box([q - 0.015, 0, -0.1], [q + 0.015, 0.37, 0.1], M.BLACK, 0, 1, "", t);
        if (hash(k * 1.7) < 0.9) sitter(g, t, k);
      }
    }
    g.sheet(f([-half - 5, 0, 5.2]), sub(f([half + 5, 0, 0]), f([-half - 5, 0, 0])), [0, 0, 6.8], unitOf(sub(f([0, 0, 0]), f([0, 0, 1]))), M.STEP, 1, 0.5);
    g.box([-2.38, 2.65, 4.6], [2.38, 4.05, 4.8], M.BLACK, 0, 0.5, "", f); g.box([-2.3, 2.73, 4.58], [2.3, 3.97, 4.6], M.SCREEN, s, 0.3, "Z", f); for (const q of [-1.8, 1.8]) g.tube([f([q, 4.05, 4.7]), f([q, 6.8, 4.7])], 0.02, M.BLACK, 0, 6);
  }
  g.sheet([MID[0] - 10, MID[1] - 10, 6], [20, 0, 0], [0, 20, 0], [0, 0, -1], M.STEP, 1, 1);
  // a lighting rig over the table
  const truss = (a: V3, b: V3) => { const d = sub(b, a), l = Math.hypot(...d), n = Math.round(l / 0.4), s: V3 = Math.abs(d[0]) > Math.abs(d[1]) ? [0, 0.14, 0] : [0.14, 0, 0], rail = (q: number, z: number, t: number): V3 => [a[0] + d[0] * t + s[0] * q, a[1] + d[1] * t + s[1] * q, a[2] + z]; for (const q of [-1, 1]) for (const z of [-0.14, 0.14]) g.tube([rail(q, z, 0), rail(q, z, 1)], 0.022, M.METAL, 2, 6); for (let i = 0; i < n; i++) for (const q of [-1, 1]) g.tube([rail(q, i % 2 ? -0.14 : 0.14, i / n), rail(q, i % 2 ? 0.14 : -0.14, (i + 1) / n)], 0.010, M.METAL, 2, 5); };
  const X = 3.4, Y = 2.7, z = 3.6; truss([MID[0] - X, MID[1] - Y, z], [MID[0] + X, MID[1] - Y, z]); truss([MID[0] - X, MID[1] + Y, z], [MID[0] + X, MID[1] + Y, z]); truss([MID[0] - X, MID[1] - Y, z], [MID[0] - X, MID[1] + Y, z]); truss([MID[0] + X, MID[1] - Y, z], [MID[0] + X, MID[1] + Y, z]);
  for (let i = 0; i < 6; i++) for (const q of [-1, 1]) { const x = MID[0] - X + 0.6 + i * 1.12, y = MID[1] + q * Y; g.lathe([x, y, z - 0.42], [[0.075, 0], [0.085, 0.03], [0.07, 0.2], [0, 0.22]], M.BLACK, 0, 12); g.lathe([x, y, z - 0.415], [[0.07, 0], [0, 0]], M.SPOT, i, 12); }
  for (const s of [0, 1]) {                                                                       // the players' chairs, and a table between them
    const y = 0.02 + 1.08 * s, f: Frame = (v) => [-2.25 + v[0], y + v[1], F + v[2]]; g.box([-0.24, -0.25, 0.38], [0.24, 0.25, 0.47], M.CHAIR, 1, 0.15, "", f); g.box([-0.28, -0.25, 0.45], [-0.21, 0.25, 0.98], M.CHAIR, 1, 0.15, "", f); for (const a of [-0.2, 0.2]) for (const b of [-0.2, 0.2]) g.drum(-2.25 + a, y + b, F, F + 0.38, 0.014, M.METAL, 2, 8);
  }
  g.lathe([-2.25, 0.56, F], [[0, 0.508], [0.2, 0.508], [0.2, 0.532], [0, 0.532]], M.COUNTER, 0, 24); g.drum(-2.25, 0.56, F, F + 0.51, 0.02, M.METAL, 2, 10); g.drum(-2.25, 0.56, F, F + 0.02, 0.15, M.METAL, 2, 18); for (const q of [-0.08, 0.08]) glass(g, -2.21, 0.56 + q, F + 0.532, 0.0);
  plainLamps(g, 0, 6);
}
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], unitOf = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };

/* The lake --------------------------------------------------------------- */
const h2 = (x: number, y: number) => { let a = x * 0.1031, b = y * 0.1031, c = x * 0.1031; a -= Math.floor(a); b -= Math.floor(b); c -= Math.floor(c); const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; const r = (a + b) * c; return r - Math.floor(r); };
function noise(x: number, y: number) { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const a = h2(i, j), b = h2(i + 1, j), c = h2(i, j + 1), d = h2(i + 1, j + 1); return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v; }
function ridged(x: number, y: number) { let s = 0, a = 0.5, w = 1; for (let i = 0; i < 7; i++) { let v = 1 - Math.abs(2 * noise(x, y) - 1); v *= v * w; w = Math.min(1, v * 1.6); s += a * v; a *= 0.48; [x, y] = [(0.8 * x + 0.6 * y) * 2.07 + 11.3, (-0.6 * x + 0.8 * y) * 2.07 + 11.3]; } return s; }
const smooth = (a: number, b: number, t: number) => { t = Math.max(0, Math.min(1, (t - a) / (b - a))); return t * t * (3 - 2 * t); };
const shore = (a: number) => 95 + 14 * Math.sin(a * 2 + 1) + 9 * Math.sin(a * 5) + 4 * Math.sin(a * 11 + 2);
/** Height of the land above the ice, x and y from the middle of the table. */
export function land(x: number, y: number) {
  const r = Math.hypot(x, y), out = r - shore(Math.atan2(y, x)); if (out < 0) return 0;
  const m = smooth(230, 1150, r); return Math.min(out * 0.5, 0.4 + Math.min(out * 0.07, 18) + 6 * noise(x * 0.014, y * 0.014) * Math.min(out / 60, 1)) + (m > 0 ? 620 * m * ridged(x * 0.00150 + 3.7, y * 0.00150 + 3.7) : 0);
}
function pine(g: Mesh, x: number, y: number, z: number, tall: number, id: number, fine: boolean) {
  const seg = fine ? 14 : 6, n = fine ? 7 : 3, wide = tall * (0.17 + 0.05 * hash(id)), at = g.count; if (fine) g.drum(x, y, z - 0.3, z + tall * 0.2, tall * 0.018, M.LOG, 1, 6);
  for (let k = 0; k < n; k++) { const t = k / n, r = wide * (1 - t * 0.86), b = z + tall * (0.12 + 0.88 * t), h = tall * (0.88 / n) * 1.55; g.lathe([x, y, b], fine ? [[r * 0.35, h * 0.10], [r, 0], [r * 0.55, h * 0.42], [0.01, Math.min(h, z + tall - b)]] : [[r, 0], [0.01, Math.min(h, z + tall - b)]], M.PINE, id % 1000, seg, fine); }
  for (let i = at; i < g.count; i++) { const a = Math.atan2(g.p[i * 3 + 1] - y, g.p[i * 3] - x), k = 1 + (fine ? 0.13 : 0.1) * Math.sin(a * 5 + id + g.p[i * 3 + 2] * 2.1); g.p[i * 3] = x + (g.p[i * 3] - x) * k; g.p[i * 3 + 1] = y + (g.p[i * 3 + 1] - y) * k; }
}
function lake(g: Mesh) {
  const [cx, cy] = MID, near = 9; g.sheet([cx - near, cy - near, F], [2 * near, 0, 0], [0, 2 * near, 0], [0, 0, 1], M.ICE, 0, 0.13);
  const grid = (rows: number, n: number, at: (i: number, a: number) => V3, m: number, flip = 1) => {
    const o = g.count, P: V3[] = []; for (let i = 0; i < rows; i++) for (let k = 0; k <= n; k++) P.push(at(i, k / n * TAU));
    for (let i = 0; i < rows; i++) for (let k = 0; k <= n; k++) { const q = i * (n + 1), a = P[q + (k + 1) % n], b = P[q + (k - 1 + n) % n], c = P[Math.min(rows - 1, i + 1) * (n + 1) + k], d = P[Math.max(0, i - 1) * (n + 1) + k], u = sub(a, b), v = sub(c, d); g.vertex(P[q + k], unitOf([(v[1] * u[2] - v[2] * u[1]) * flip, (v[2] * u[0] - v[0] * u[2]) * flip, (v[0] * u[1] - v[1] * u[0]) * flip]), m, 0); }
    for (let i = 0; i + 1 < rows; i++) for (let k = 0; k < n; k++) { const q = o + i * (n + 1) + k; g.idx.push(q, q + 1, q + n + 2, q, q + n + 2, q + n + 1); }
  };
  // from the square of ice out to the shore, then the land up to the peaks
  grid(16, 128, (i, a) => { const sq = near / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), end = shore(a) + 1, r = i ? sq + (end - sq) * (i / 15) ** 1.6 : sq; return [cx + r * Math.cos(a), cy + r * Math.sin(a), F]; }, M.ICE);
  grid(90, 520, (i, a) => { const t = i / 89, s = shore(a), r = s - 0.5 + (1500 - s) * (0.08 * t + 0.92 * t ** 2.2), x = r * Math.cos(a), y = r * Math.sin(a); return [cx + x, cy + y, F + (i ? land(x, y) : -0.4)]; }, M.ROCK);
  g.ball([cx, cy, F], 3600, M.SKY, 0, 32);
  for (let i = 0, n = 0; i < 5200 && n < 1500; i++) { const a = hash(i + 0.3) * TAU, s = shore(a), r = s + 3 + 250 * hash(i * 1.7) ** 1.7, x = r * Math.cos(a), y = r * Math.sin(a); if (noise(x * 0.03 + 7, y * 0.03) < 0.42) continue; n++; pine(g, cx + x, cy + y, F + land(x, y) - 0.2, 7 + 8 * hash(i * 3.1), i, false); }
  // close by: snow banked round the rink, pines, lanterns, benches, a cabin, a snowman and a fire
  const place = (a: number, r: number): [number, number] => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  for (let i = 0; i < 46; i++) { const a = i / 46 * TAU + 0.1 * hash(i), r = 21 + 3 * Math.sin(a * 3) + hash(i * 2.2), [x, y] = place(a, r); if (i % 12 === 3) continue; g.ball([x, y, F - 0.1], [1.9 + hash(i * 3.3), 1.6 + hash(i * 4.1), 0.45 + 0.4 * hash(i * 5.7)], M.SNOW, i, 14); }
  for (let i = 0; i < 15; i++) { const a = i * 2.399, r = 25 + 22 * hash(i * 9.1), [x, y] = place(a, r); g.ball([x, y, F - 0.35], [3.2, 2.9, 0.85], M.SNOW, i, 16); pine(g, x, y, F + 0.3, 5 + 4.5 * hash(i * 6.3), i + 60, true); if (i % 2) pine(g, x + 1.6, y + 1.1, F + 0.2, 2.6 + 2 * hash(i), i + 90, true); }
  for (let i = 0; i < 9; i++) { const [x, y] = place(i / 9 * TAU + 0.35, 8.6); g.drum(x, y, F, F + 2.1, 0.045, M.LOG, 0, 8); g.tube([[x, y, F + 2.05], [x + (cx - x) * 0.045, y + (cy - y) * 0.045, F + 2.12]], 0.018, M.BLACK, 0, 6); const c: V3 = [x + (cx - x) * 0.045, y + (cy - y) * 0.045, F + 1.86]; g.lathe(c, [[0.06, 0], [0.075, 0.18]], M.GLOBE, 1, 6); g.lathe(c, [[0.1, 0.18], [0.02, 0.27], [0, 0.27]], M.BLACK, 0, 6); g.drum(c[0], c[1], c[2] - 0.02, c[2], 0.075, M.BLACK, 0, 6); g.ball([x, y, F], [0.35, 0.35, 0.16], M.SNOW, i, 10); }
  for (const a of [0.7, 2.4, 3.9, 5.5]) { const [x, y] = place(a, 6.4), f: Frame = (v) => [x + -Math.sin(a) * v[0] + Math.cos(a) * v[2], y + Math.cos(a) * v[0] + Math.sin(a) * v[2], F + v[1]]; g.box([-0.8, 0.42, -0.2], [0.8, 0.48, 0.2], M.LOG, 0, 0.2, "", f); g.box([-0.8, 0.70, 0.2], [0.8, 0.90, 0.24], M.LOG, 0, 0.3, "", f); for (const q of [-0.6, 0.6]) { g.box([q - 0.05, 0, -0.17], [q + 0.05, 0.42, 0.17], M.LOG, 1, 0.3, "", f); g.box([q - 0.04, 0.42, 0.2], [q + 0.04, 0.9, 0.23], M.LOG, 1, 0.3, "", f); } }
  const [hx, hy] = place(3.55, 24), ch = Math.cos(3.55), sh = Math.sin(3.55), f: Frame = (v) => [hx + -sh * v[0] - ch * v[2], hy + ch * v[0] - sh * v[2], F + v[1]];
  g.ball([hx, hy, F - 0.3], [6, 6, 0.55], M.SNOW, 3, 18); for (let k = 0; k < 11; k++) for (const [a, b] of [[[-2.6, -2], [2.6, -2]], [[-2.6, 2], [2.6, 2]], [[-2.6, -2.2], [-2.6, 2.2]], [[2.6, -2.2], [2.6, 2.2]]]) g.tube([f([a[0], 0.3 + k * 0.23, a[1]]), f([b[0], 0.3 + k * 0.23, b[1]])], 0.125, M.LOG, 0, 8);
  for (const q of [-1, 1]) { const a = f([-3.0, 2.55, q * 2.6]), b = f([3.0, 2.55, q * 2.6]), c = f([-3.0, 4.35, 0]), n = unitOf([f([0, 1.8, q])[0] - f([0, 0, 0])[0], f([0, 1.8, q])[1] - f([0, 0, 0])[1], 1.4]); g.sheet(a, sub(b, a), sub(c, a), n, M.SNOW, 9, 0.5); g.sheet([a[0], a[1], a[2] - 0.14], sub(b, a), sub(c, a), [-n[0], -n[1], -n[2]], M.LOG, 1, 0.8); g.sheet([a[0], a[1], a[2] - 0.14], sub(b, a), [0, 0, 0.14], unitOf([n[0], n[1], 0]), M.SNOW, 9, 0.5); }
  for (const e of [-2.6, 2.6]) for (let k = 0; k < 6; k++) { const w = 2.1 * (1 - k / 6.4); g.tube([f([e, 2.75 + k * 0.23, -w]), f([e, 2.75 + k * 0.23, w])], 0.125, M.LOG, 0, 8); }
  g.box([-0.5, 0.2, 2.02], [0.5, 2.1, 2.16], M.DOOR, 1, 0.3, "", f); for (const q of [-1.6, 1.6]) { g.box([q - 0.5, 1.05, 2.05], [q + 0.5, 1.95, 2.15], M.FRAME, 0, 0.3, "", f); g.box([q - 0.42, 1.13, 2.1], [q + 0.42, 1.87, 2.165], M.WINDOW, 0, 0.3, "", f); } const c0 = f([1.7, 0, -0.6]); g.box([c0[0] - 0.35, c0[1] - 0.35, F + 2.8], [c0[0] + 0.35, c0[1] + 0.35, F + 5.0], M.BLACK, 3, 0.5); g.ball([c0[0], c0[1], F + 5.0], [0.42, 0.42, 0.14], M.SNOW, 1, 10);
  const [sx, sy] = place(1.9, 11.5), to: V3 = unitOf([cx - sx, cy - sy, 0]); g.ball([sx, sy, F + 0.42], 0.5, M.SNOW, 5, 20); g.ball([sx, sy, F + 1.12], 0.36, M.SNOW, 5, 18); g.ball([sx, sy, F + 1.66], 0.25, M.SNOW, 5, 16); const face = (s: number, z: number, o: number): V3 => [sx + to[0] * o - to[1] * s, sy + to[1] * o + to[0] * s, F + z];
  for (const q of [-0.09, 0.09]) g.ball(face(q, 1.72, 0.23), 0.026, M.BLACK, 0, 8); for (const z of [1.0, 1.15, 1.3]) g.ball(face(0, z, 0.355), 0.028, M.BLACK, 0, 8); g.tube([face(0, 1.65, 0.2), face(0, 1.64, 0.52)], (t) => 0.035 * (1 - 0.9 * t), M.RED, 4, 8); g.tube(ring(18, (a) => [sx + 0.25 * Math.cos(a), sy + 0.25 * Math.sin(a), F + 1.46]), 0.05, M.RED, 1, 8, true); g.drum(sx, sy, F + 1.86, F + 1.89, 0.3, M.BLACK, 0, 18); g.drum(sx, sy, F + 1.89, F + 2.2, 0.19, M.BLACK, 0, 18); for (const q of [-1, 1]) g.tube([face(q * 0.3, 1.2, 0), face(q * 0.62, 1.42, 0.1), face(q * 0.85, 1.5, 0.16)], 0.014, M.LOG, 1, 5);
  const [bx, by] = place(4.75, 9.6); for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; g.ball([bx + 0.5 * Math.cos(a), by + 0.5 * Math.sin(a), F + 0.05], [0.14, 0.13, 0.11], M.BLACK, 3, 8); } for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; g.tube([[bx + 0.36 * Math.cos(a), by + 0.36 * Math.sin(a), F + 0.05], [bx - 0.05 * Math.cos(a), by - 0.05 * Math.sin(a), F + 0.46]], 0.05, M.LOG, 1, 7); } g.lathe([bx, by, F + 0.1], [[0.26, 0], [0.24, 0.2], [0.13, 0.5], [0, 0.85]], M.FLAME, 0, 12, true);
}

/** The model of a place. With `shade`, also the player's own table, which is only there to throw shadows. */
export function model(place: TableStyle, shade = false): { mesh: Mesh; drawn: number; vertices: number } {
  const g = new Mesh(); (place === "blue" ? bar : place === "green" ? arena : lake)(g);
  const drawn = g.idx.length, vertices = g.count;
  if (shade) table(g, 0, 0);
  return { mesh: g, drawn, vertices };
}
/** Light is kept as three layers of small steps, the cube root of its strength over 4, so that it packs well. */
export function unpack(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const n = bytes.length / 3, out = new Uint8Array(n * 4);
  for (let c = 0; c < 3; c++) for (let i = 0, v = 0; i < n; i++) { v = (v + bytes[c * n + i]) & 255; out[i * 4 + c] = v; }
  return out;
}
