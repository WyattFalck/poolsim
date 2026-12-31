/*
 * Works out the light on every vertex of the places in game/place.ts: lamps with soft shadows, daylight, and light
 * bounced off everything else, three times over. Run after changing a model, as README.md says.
 */
import { writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { LAMPS, M, model } from "../game/place";
import type { TableStyle } from "../game/tables";

type V3 = [number, number, number];
let seed = 7; const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const WARM: V3 = [1, 0.8, 0.55], GLOW: V3 = [1, 0.66, 0.34], SUN: V3 = [0.5505, 0.7865, 0.28];
const COLOR: Record<number, V3> = { [M.CLOTH]: [0.01, 0.12, 0.05], [M.CUSHION]: [0.01, 0.12, 0.05], [M.RAIL]: [0.12, 0.04, 0.015], [M.CUP]: [0.02, 0.015, 0.01], [M.PLANKS]: [0.13, 0.062, 0.03], [M.SHADE]: [0.4, 0.4, 0.3], [M.WALL]: [0.17, 0.06, 0.035], [M.PANEL]: [0.1, 0.035, 0.014], [M.COUNTER]: [0.15, 0.05, 0.02],
  [M.SHELF]: [0.14, 0.055, 0.02], [M.GLASS]: [0.3, 0.2, 0.1], [M.LABEL]: [0.3, 0.2, 0.15], [M.SEAT]: [0.17, 0.018, 0.012], [M.METAL]: [0.4, 0.3, 0.18], [M.ROOF]: [0.08, 0.06, 0.05], [M.CUE]: [0.4, 0.25, 0.12], [M.BASE]: [0.08, 0.026, 0.01], [M.PICTURE]: [0.3, 0.2, 0.12], [M.JUKE]: [0.16, 0.05, 0.02], [M.DOOR]: [0.13, 0.04, 0.015],
  [M.CARPET]: [0.012, 0.025, 0.07], [M.STEP]: [0.035, 0.037, 0.05], [M.CROWD]: [0.15, 0.13, 0.12], [M.CHAIR]: [0.03, 0.05, 0.14], [M.SNOW]: [0.8, 0.84, 0.9], [M.PINE]: [0.12, 0.15, 0.15], [M.ROCK]: [0.6, 0.62, 0.66], [M.ICE]: [0.35, 0.45, 0.55], [M.LOG]: [0.16, 0.08, 0.04], [M.RED]: [0.3, 0.05, 0.03] };
const times = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const shines = (m: number, id: number): V3 | null => m === M.SHADE && id === 2 ? [0.55, 0.24, 0.07] : m === M.STRIP ? (id ? [0.5, 0.7, 1.2] : [5.5, 3.0, 1.1]) : m === M.NEON ? ([[12, 0.9, 0.6], [0.5, 3.4, 9], [8, 3.4, 0.4], [0.6, 5, 1.8]] as V3[])[id] : m === M.GLOW ? (id ? [0.9, 0.65, 0.34] : [2.4, 0.9, 1.3]) : m === M.EXIT ? [0, 0.42, 0.14]
  : m === M.SCREEN ? [0.10, 0.10, 0.22] : m === M.BOARD ? [0.004, 0.016, 0.055] : m === M.WINDOW ? [3, 1.7, 0.7] : m === M.GLOBE && id ? [6, 3.4, 1.3] : m === M.FLAME ? [14, 5.2, 1.0] : m === M.LAMP || m === M.GLOBE || m === M.SPOT ? [0, 0, 0] : null;     // these last are counted as lamps instead
interface Light { at: V3; r: number; e: V3; down: boolean; free?: boolean }
const lightsOf = (place: TableStyle): Light[] => {
  const own = LAMPS.map((at): Light => ({ at: [at[0], at[1], at[2] + 0.009], r: 0.13, e: times(WARM, 30), down: true }));
  if (place === "ice") return [];
  if (place === "green") return [...own.map((l) => ({ ...l, e: times(WARM, 40) })), ...([[4, 0, 5.2, 0.55, 0.66, 1, 40], [-4, 0, 5.2, 0.55, 0.66, 1, 40], [0, 3.4, 5.2, 0.85, 0.7, 1, 40], [0, -3.4, 5.2, 0.85, 0.7, 1, 40], [0, 0, 5, 1, 0.9, 0.75, 60]] as number[][]).map(([x, y, z, r, g, b, k]): Light => ({ at: [1.12 + x, 0.56 + y, z], r: 0.45, e: [r * k, g * k, b * k], down: true }))];
  const globe = (x: number, y: number, z: number, k: number, r = 0.075): Light => ({ at: [x, y, z], r, e: times(GLOW, k), down: false });
  return [...own, ...[-3.3, 3.4].flatMap((y) => own.map((l): Light => ({ ...l, at: [l.at[0], l.at[1] + y, l.at[2]] }))), ...[0, 1, 2, 3].map((i) => globe(-2.35, -1.9 + 1.25 * i, 1.18, 34)), globe(4.35, -1.75, 1.12, 44), globe(4.55, 2.95, 1.12, 44), globe(-1.15, -3.55, 1.12, 44), globe(5.38, -0.35, 1.70, 170, 0.045), globe(5.38, 1.55, 1.70, 170, 0.045),
    // a little light from above that comes from nowhere in sight, so that the far corners can be made out
    ...[[-0.6, -2.2], [3.6, -2.4], [3.4, 2.6], [-0.6, 2.7], [5.0, 0.6]].map(([x, y]): Light => ({ at: [x, y, 2.0], r: 0.3, e: times(WARM, 3.2), down: true }))];
};

const place = process.argv[2] as TableStyle, RAYS = Number(process.argv[3] ?? 48), t0 = Date.now(), { mesh, vertices } = model(place, true), tris = mesh.idx.length / 3;
const P = Float32Array.from(mesh.p), N = Float32Array.from(mesh.n), I = Uint32Array.from(mesh.idx), lights = lightsOf(place), outside = place === "ice";
// A tree of boxes over the triangles
const skip = new Uint8Array(tris), order: number[] = []; for (let t = 0; t < tris; t++) { const m = mesh.m[I[t * 3] * 2]; if (m === M.SKY || m === M.LAMP || m === M.GLOBE || m === M.SPOT || (m === M.GLASS)) { skip[t] = 1; if (m === M.GLOBE && outside) skip[t] = 0; } if (!skip[t]) order.push(t); }
const mids = new Float32Array(tris * 3); for (let t = 0; t < tris; t++) for (let k = 0; k < 3; k++) mids[t * 3 + k] = (P[I[t * 3] * 3 + k] + P[I[t * 3 + 1] * 3 + k] + P[I[t * 3 + 2] * 3 + k]) / 3;
const T = Uint32Array.from(order), nodes: number[] = [], boxes: number[] = [];
function grow(a: number, b: number): number {
  const at = nodes.length / 3, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; nodes.push(0, 0, 0); for (let i = a; i < b; i++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) { const v = P[I[T[i] * 3 + c] * 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  boxes.push(...lo, ...hi); if (b - a <= 4) { nodes[at * 3] = a; nodes[at * 3 + 1] = b; return at; }
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = a; i < b; i++) for (let k = 0; k < 3; k++) { const v = mids[T[i] * 3 + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
  const k = [0, 1, 2].reduce((p, q) => mx[q] - mn[q] > mx[p] - mn[p] ? q : p), part = T.slice(a, b).sort((p, q) => mids[p * 3 + k] - mids[q * 3 + k]); T.set(part, a);
  const h = (a + b) >> 1; grow(a, h); nodes[at * 3 + 2] = grow(h, b); nodes[at * 3] = -1; return at;
}
grow(0, T.length); const ND = Int32Array.from(nodes), BX = Float32Array.from(boxes), stack = new Int32Array(64);
let hu = 0, hv = 0, hd = 0;
/** The first triangle along a ray, or -1; any: stop at whichever is found first. */
function cast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number, any: boolean): number {
  let top = 1, hit = -1; stack[0] = 0; const ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9);
  while (top) {
    const n = stack[--top], b = n * 6, x0 = (BX[b] - ox) * ix, x1 = (BX[b + 3] - ox) * ix, y0 = (BX[b + 1] - oy) * iy, y1 = (BX[b + 4] - oy) * iy, z0 = (BX[b + 2] - oz) * iz, z1 = (BX[b + 5] - oz) * iz;
    const near = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), out = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)); if (out < 0 || near > out || near > far) continue;
    if (ND[n * 3] < 0) { stack[top++] = ND[n * 3 + 2]; stack[top++] = n + 1; continue; }
    for (let i = ND[n * 3]; i < ND[n * 3 + 1]; i++) {
      const t = T[i], a = I[t * 3] * 3, c = I[t * 3 + 1] * 3, d = I[t * 3 + 2] * 3, ax = P[a], ay = P[a + 1], az = P[a + 2], e1 = P[c] - ax, e2 = P[c + 1] - ay, e3 = P[c + 2] - az, f1 = P[d] - ax, f2 = P[d + 1] - ay, f3 = P[d + 2] - az;
      const px = dy * f3 - dz * f2, py = dz * f1 - dx * f3, pz = dx * f2 - dy * f1, det = e1 * px + e2 * py + e3 * pz; if (Math.abs(det) < 1e-14) continue; const q = 1 / det, tx = ox - ax, ty = oy - ay, tz = oz - az, u = (tx * px + ty * py + tz * pz) * q; if (u < 0 || u > 1) continue;
      const qx = ty * e3 - tz * e2, qy = tz * e1 - tx * e3, qz = tx * e2 - ty * e1, v = (dx * qx + dy * qy + dz * qz) * q; if (v < 0 || u + v > 1) continue; const k = (f1 * qx + f2 * qy + f3 * qz) * q;
      if (k > 1e-5 && k < far) { far = k; hit = t; hu = u; hv = v; hd = k; if (any) return t; }
    }
  }
  return hit;
}
// Neon, lanterns, the fire: lit things too small to be found by chance
const tiny = (t: number) => { const v = I[t * 3] * 2, m = mesh.m[v]; return m === M.NEON || (m === M.STRIP && !mesh.m[v + 1]) || (m === M.GLOW) || m === M.EXIT || m === M.WINDOW || m === M.FLAME || (m === M.GLOBE && outside); };
const small: { at: V3; e: V3; area: number; tris: number[]; sums: number[] }[] = []; { let was = -1, last: V3 = [0, 0, 0]; for (let t = 0; t < tris; t++) { if (!tiny(t)) { was = -1; continue; } const v = I[t * 3] * 2, k = mesh.m[v] * 99 + mesh.m[v + 1], c: V3 = [mids[t * 3], mids[t * 3 + 1], mids[t * 3 + 2]]; if (k !== was || Math.hypot(c[0] - last[0], c[1] - last[1], c[2] - last[2]) > 0.9) small.push({ at: [0, 0, 0], e: shines(mesh.m[v], mesh.m[v + 1])!, area: 0, tris: [], sums: [] }); was = k; last = c; const q = small[small.length - 1], [A, B, C] = [I[t * 3] * 3, I[t * 3 + 1] * 3, I[t * 3 + 2] * 3], a = [P[B] - P[A], P[B + 1] - P[A + 1], P[B + 2] - P[A + 2]], b = [P[C] - P[A], P[C + 1] - P[A + 1], P[C + 2] - P[A + 2]]; q.area += Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]) / 2; q.tris.push(t); q.sums.push(q.area); for (let j = 0; j < 3; j++) q.at[j] += (c[j] - q.at[j]) / q.tris.length; } }
const n = P.length / 3, direct = new Float32Array(n * 3), bad = new Uint8Array(n), lift = (i: number) => outside && Math.hypot(P[i * 3], P[i * 3 + 1]) > 60 ? 0.25 : 0.003;
for (let i = 0; i < n; i++) {
  const x = N[i * 3], y = N[i * 3 + 1], z = N[i * 3 + 2], e = lift(i), ox = P[i * 3] + x * e, oy = P[i * 3 + 1] + y * e, oz = P[i * 3 + 2] + z * e, m = mesh.m[i * 2]; if (m === M.SKY) continue;
  // whatever shines and is small: a point on each, weighed by its size and how far it is turned away
  for (const q of small) {
    const near = (q.at[0] - ox) ** 2 + (q.at[1] - oy) ** 2 + (q.at[2] - oz) ** 2; if (q.area * q.e[0] + q.area * q.e[2] < near * 0.0012) continue; const K = near < 1 ? 20 : 8;
    for (let k = 0; k < K; k++) {
      const pick = (k + rnd()) / K * q.area; let a = 0, b = q.sums.length - 1; while (a < b) { const h = (a + b) >> 1; if (q.sums[h] < pick) a = h + 1; else b = h; } const t = q.tris[a]; let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const [A, B, C] = [I[t * 3] * 3, I[t * 3 + 1] * 3, I[t * 3 + 2] * 3], dx = P[A] * (1 - u - v) + P[B] * u + P[C] * v - ox, dy = P[A + 1] * (1 - u - v) + P[B + 1] * u + P[C + 1] * v - oy, dz = P[A + 2] * (1 - u - v) + P[B + 2] * u + P[C + 2] * v - oz, d = Math.hypot(dx, dy, dz); if (d < 0.004) continue;
      const c = (dx * x + dy * y + dz * z) / d, g = -(dx * N[A] + dy * N[A + 1] + dz * N[A + 2]) / d; if (c <= 0 || g <= 0 || cast(ox, oy, oz, dx / d, dy / d, dz / d, d - 0.004, true) >= 0) continue;
      const w = Math.min(c * g * q.area / (Math.PI * Math.max(d * d, 0.004)) / K, 0.5 / K); for (let j = 0; j < 3; j++) direct[i * 3 + j] += q.e[j] * w;
    }
  }
  if (outside) { const c = x * SUN[0] + y * SUN[1] + z * SUN[2], soft = m === M.PINE || m === M.SNOW ? 0.12 : 0; if (c > -soft) { let open = 0; for (let k = 0; k < 6; k++) if (cast(ox, oy, oz, SUN[0] + (rnd() - 0.5) * 0.03, SUN[1] + (rnd() - 0.5) * 0.03, SUN[2] + (rnd() - 0.5) * 0.03, 1e5, true) < 0) open++; const q = (c + soft) / (1 + soft) * open / 6; direct[i * 3] += 0.62 * q; direct[i * 3 + 1] += 0.345 * q; direct[i * 3 + 2] += 0.175 * q; } continue; }
  for (const l of lights) {
    const far = (l.at[0] - ox) ** 2 + (l.at[1] - oy) ** 2 + (l.at[2] - oz) ** 2, K = far > 25 ? 3 : 9; if (l.down && oz > l.at[2]) continue;
    for (let k = 0; k < K; k++) {
      const a = 2 * Math.PI * rnd(), r = Math.sqrt(rnd()) * l.r; let q: V3 = [l.at[0] + r * Math.cos(a), l.at[1] + r * Math.sin(a), l.at[2]]; if (!l.down) q = [l.at[0] + (rnd() - 0.5) * l.r, l.at[1] + (rnd() - 0.5) * l.r, l.at[2] + (rnd() - 0.5) * l.r];
      const dx = q[0] - ox, dy = q[1] - oy, dz = q[2] - oz, d = Math.hypot(dx, dy, dz), c = (dx * x + dy * y + dz * z) / d, g = l.down ? dz / d : 1; if (c <= 0 || g <= 0) continue;
      const w = c * g * l.r * l.r / Math.max(d * d, 0.003) / K; if (w * l.e[0] < 1e-5 || cast(ox, oy, oz, dx / d, dy / d, dz / d, d - 0.006, true) >= 0) continue; for (let j = 0; j < 3; j++) direct[i * 3 + j] += l.e[j] * w;
    }
  }
}
console.log(place, "vertices", vertices, "triangles", tris, "lamps", ((Date.now() - t0) / 1000).toFixed(1) + "s");
let light = direct.slice(); const sky = (z: number): V3 => { const u = Math.min(1, Math.max(0, z * 2.4)) ** 0.55; return [0.13 - 0.105 * u, 0.115 - 0.06 * u, 0.125 - 0.01 * u]; };
for (let pass = 0; pass < 3; pass++) {
  const next = direct.slice(), K = pass === 2 ? RAYS : RAYS >> 1;
  for (let i = 0; i < n; i++) {
    const x = N[i * 3], y = N[i * 3 + 1], z = N[i * 3 + 2], e = lift(i), ox = P[i * 3] + x * e, oy = P[i * 3 + 1] + y * e, oz = P[i * 3 + 2] + z * e, sum = [0, 0, 0]; if (mesh.m[i * 2] === M.SKY) continue; let within = 0;
    const turn = rnd(); for (let k = 0; k < K; k++) {
      const w = 1 - 2 * (k + rnd()) / K, a = 2 * Math.PI * (k * 0.618034 + turn), r = Math.sqrt(Math.max(0, 1 - w * w)); let dx = x + r * Math.cos(a), dy = y + r * Math.sin(a), dz = z + w; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      const t = cast(ox, oy, oz, dx, dy, dz, 1e5, false); if (t < 0) { if (outside) { const q = sky(dz); for (let j = 0; j < 3; j++) sum[j] += q[j] * 1.35; } continue; }
      const v = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]], m = mesh.m[v[0] * 2], g = shines(m, mesh.m[v[0] * 2 + 1]); if (N[v[0] * 3] * dx + N[v[0] * 3 + 1] * dy + N[v[0] * 3 + 2] * dz > 0.2 && hd < 0.5) { within++; continue; }
      if (g) { if (!tiny(t)) for (let j = 0; j < 3; j++) sum[j] += Math.min(g[j], 9); continue; } const c = COLOR[m] ?? [0.05, 0.05, 0.05]; for (let j = 0; j < 3; j++) sum[j] += c[j] * (light[v[0] * 3 + j] * (1 - hu - hv) + light[v[1] * 3 + j] * hu + light[v[2] * 3 + j] * hv);
    }
    if (pass === 2 && within > K * 0.35) bad[i] = 1; const ok = K - within || 1; for (let j = 0; j < 3; j++) next[i * 3 + j] += sum[j] / ok + (outside ? 0 : place === "green" ? [0.010, 0.011, 0.016][j] : [0.0105, 0.0072, 0.0048][j]);
  }
  light = next;
}
// Corners that are inside something else take their light from their neighbours
for (let round = 0; round < 6; round++) { const sum = new Float32Array(n * 4); for (let t = 0; t < tris; t++) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { const p = I[t * 3 + a], q = I[t * 3 + b]; if (bad[p] && !bad[q]) { for (let j = 0; j < 3; j++) sum[p * 4 + j] += light[q * 3 + j]; sum[p * 4 + 3]++; } } for (let i = 0; i < n; i++) if (bad[i] && sum[i * 4 + 3]) { bad[i] = 0; for (let j = 0; j < 3; j++) light[i * 3 + j] = sum[i * 4 + j] / sum[i * 4 + 3]; } }
const out = new Uint8Array(vertices * 3); let peak = 0; for (let c = 0; c < 3; c++) for (let i = 0, was = 0; i < vertices; i++) { peak = Math.max(peak, light[i * 3 + c]); const v = Math.round(255 * Math.cbrt(Math.min(1, light[i * 3 + c] / 4))); out[c * vertices + i] = (v - was) & 255; was = v; }
const z = gzipSync(out, { level: 9 }); writeFileSync(process.argv[4], z); console.log("done", ((Date.now() - t0) / 1000).toFixed(1) + "s", "peak", peak.toFixed(2), "size", z.length);
