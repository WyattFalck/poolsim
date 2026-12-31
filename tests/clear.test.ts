import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { cueLine } from "../game/eye";
import { Figure, moved } from "../game/figure";
import { OPPONENT, between, gaze, shooting, stand, type Pose, type Shot3, type Vec } from "../game/people";
import { PHYS } from "../game/physics";

const NAMES = ["red", "vest", "gilet", "tee", "hoodie", "denim", "cardigan", "suit"];
function body(name: string) {
  const b = Uint8Array.from(gunzipSync(readFileSync(`game/assets/people/${name}.body`))), v = new DataView(b.buffer), long = v.getUint32(0, true), o = 4 + long;
  const h = JSON.parse(new TextDecoder().decode(b.subarray(4, o))) as { bones: [string, number, number, number, number][]; verts: number; parts: number[] };
  const skin = Array.from({ length: h.verts }, (_, i) => { const q = o + i * 24; return { p: [0, 2, 4].map((k) => v.getInt16(q + k, true) / 14000) as Vec, b: [...b.subarray(q + 16, q + 20)], w: [...b.subarray(q + 20, q + 24)].map((k) => k / 255) }; });
  const own = (i: number) => /^R (Hand|Finger|Forearm)|^L (Hand|Finger)/.test(h.bones[skin[i].b[0]][0]), tris: number[][] = [];     // the hands are meant to be on it
  for (let i = 0, q = o + h.verts * 24; i < h.parts[0] + h.parts[1]; i += 3) { const t = [0, 2, 4].map((k) => v.getUint16(q + i * 2 + k, true)); if (!t.some(own)) tris.push(t); }
  return { figure: new Figure(h.bones.map(([n, parent, ...at]) => ({ name: n, parent, at: at as Vec }))), skin, tris, names: h.bones.map((k) => k[0]) };
}
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** The parts of a body that the middle of the cue goes through. */
function through(b: ReturnType<typeof body>, pose: Pose): string[] {
  const { moves } = b.figure.pose({ pose, outfit: OPPONENT.blue, light: [0, 0, 1, 1] }), a = pose.cue[0], d = sub(pose.cue[1], a), found = new Set<string>();
  const at = b.skin.map((v) => { const o: Vec = [0, 0, 0]; v.w.forEach((w, i) => { if (w) moved(moves[v.b[i]], v.p).forEach((k, j) => { o[j] += k * w; }); }); return o; });
  for (const t of b.tris) {
    const A = at[t[0]], e = sub(at[t[1]], A), g = sub(at[t[2]], A), h = cross(d, g), k = dot(e, h); if (Math.abs(k) < 1e-12) continue;
    const s = sub(a, A), u = dot(s, h) / k, q = cross(s, e), v = dot(d, q) / k, x = dot(g, q) / k; if (u >= 0 && v >= 0 && u + v <= 1 && x > 0 && x < 1) found.add(b.names[b.skin[t[0]].b[0]]);
  }
  return [...found];
}
const shot = (x: number, y: number, dir: number, aim: number, pull: number): Shot3 => { const { tip, along } = cueLine({ x, y }, aim, pull, 0, 0); return { ball: [x, y, 0], dir, tip, butt: [0, 1, 2].map((i) => tip[i] + along[i] * PHYS.CUE) as Vec }; };

describe("a modelled player's cue", () => {
  for (const name of NAMES) it(`never goes through ${name}`, () => {
    const b = body(name), report: string[] = []; let worst = 0;
    for (const [off, low, pull] of [[0, 1, 0], [0, 1, 0.8], [0.07, 1, 0.1], [-0.07, 1, 0.1], [0.12, 1, 0], [-0.12, 1, 0], [0.12, 0.8, 0], [-0.12, 0.8, 0], [0, 0.8, 0], [0, 0.6, 0], [0, 0.4, 0], [0, 0.2, 0], [0, 0, 0]]) {
      const parts = new Map<string, number>(); let bad = 0, all = 0;
      for (const x of [0.12, 1.12, 1.9]) for (const y of [0.15, 0.56, 1.0]) for (let k = 0; k < 6; k++) {
        const dir = k / 6 * 2 * Math.PI + 0.2, s = shot(x, y, dir, dir + off, pull), over = shooting(s.ball, s.dir, s.tip, s.butt), hit = through(b, gaze(between(stand(over.x, over.y, dir, 1, 4, { hold: "cue" }), over, low), [x + 0.7 * Math.cos(dir), y + 0.7 * Math.sin(dir), 0.028])); all++; if (hit.length) bad++; for (const h of hit) parts.set(h, (parts.get(h) ?? 0) + 1);
      }
      worst = Math.max(worst, bad / all); report.push(`off ${off} low ${low} pull ${pull}: ${Math.round(100 * bad / all)}% ${[...parts].sort((p, q) => q[1] - p[1]).slice(0, 5).join(" ")}`);
    }
    if ((globalThis as { process?: { env: Record<string, string> } }).process?.env.SHOW) console.log(name + "\n" + report.join("\n"));
    expect(worst, report.join("\n")).toBe(0);
  });
  it("faces the ball being played at, wherever it is and as it moves", () => {
    for (const name of NAMES) {
      const b = body(name);
      for (const [x, y] of [[0.3, 0.3], [1.12, 0.56], [1.9, 0.9]]) for (let k = 0; k < 6; k++) for (const [far, off] of [[0.3, 0], [0.9, 0.05], [0.9, -0.12], [1.6, 0.03]]) for (const low of [0, 0.5, 1]) {
        const dir = k + 0.2, s = shot(x, y, dir, dir + off, 0.1), over = shooting(s.ball, s.dir, s.tip, s.butt), ball: Vec = [x + far * Math.cos(dir), y + far * Math.sin(dir), 0.028];
        const { moves, at } = b.figure.pose({ pose: gaze(between(stand(over.x, over.y, dir, 1, 4, { hold: "cue" }), over, low), ball), outfit: OPPONENT.blue, light: [0, 0, 1, 1] }), l = at("LEye"), r = at("REye"), to = sub(ball, [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2, (l[2] + r[2]) / 2]), face = moves[b.names.indexOf("Head")][0];
        expect(Math.acos(Math.min(1, dot(face, to) / Math.hypot(...to))) * 180 / Math.PI, `${name} ${low} ${far}`).toBeLessThan(12);
      }
    }
  });
});
