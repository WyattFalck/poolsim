import { readFileSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { Figure, moved, type Bone } from "../game/figure";
import { FLOOR, OPPONENT, darts, expression, feeling, shooting, sit, stand, stride, type Person, type Pose, type Vec } from "../game/people";

const DIR = "game/assets/people/", names = readdirSync(DIR).filter((n) => n.endsWith(".body")).map((n) => n.replace(".body", ""));
const read = (name: string) => { const b = Uint8Array.from(gunzipSync(readFileSync(DIR + name + ".body"))), long = new DataView(b.buffer).getUint32(0, true); return JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + long))) as { bones: [string, number, number, number, number][]; verts: number; parts: number[] }; };
const figure = (name: string) => new Figure(read(name).bones.map(([n, parent, ...at]): Bone => ({ name: n, parent, at: at as Vec })));
const far = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), person = (pose: Pose): Person => ({ pose, outfit: OPPONENT.blue, light: [0, 0, 1, 1], seed: 1, blink: 0.5 });
const walk = stand(3, -2, 1, 0, 3); stride(walk, 1.2, 1);
const POSES: Record<string, Pose> = {
  stand: stand(3, -2, 1, 0, 3), cue: stand(3, -2, 2, 6, 0, { hold: "cue" }), sip: stand(3, -2, 0, 2, 0, { hold: "glass" }), sit: sit(3, -2, 0, 7, 0), dart: darts(3, -2, 0, 0.7, [5.9, -2, 0.93]).pose, walk,
  shoot: shooting([0.5, 0.5, 0.028], 0, [0.44, 0.5, 0.04], [-1.02, 0.5, 0.16]),
};

describe("modelled people", () => {
  it("are all there, and everyone the game dresses has one", () => { expect(names.length).toBe(8); for (const o of Object.values(OPPONENT)) expect(names).toContain(o.body); });
  for (const name of names) for (const [what, pose] of Object.entries(POSES)) it(`${name} can ${what} without coming apart`, () => {
    const g = figure(name), { moves, at } = g.pose(person(pose)); expect(moves.flat(2).every(Number.isFinite)).toBe(true);
    // no bone is stretched: each stays as far from the one it hangs on as it is at rest
    g.bones.forEach((b, i) => { if (b.parent >= 0 && !/Thigh|Eye|[Ll]ip|Mouth|Cheek/.test(b.name)) expect(far(moved(moves[i], b.at), moved(moves[b.parent], g.bones[b.parent].at)), b.name).toBeCloseTo(far(b.at, g.bones[b.parent].at), 2); });
    for (const s of ["L ", "R "]) expect(at(s + "Foot")[2]).toBeGreaterThan(FLOOR + 0.04);
  });
  it("hold what is in their hand", () => {
    for (const name of names) for (const what of ["cue", "sip", "dart", "shoot"]) {
      const { held, at } = figure(name).pose(person(POSES[what])), v = at("R Finger2"), d = held!.b.map((k, i) => k - held!.a[i]) as Vec, l = Math.hypot(...d), t = v.reduce((s, k, i) => s + (k - held!.a[i]) * d[i], 0) / l / l;
      expect(far(v, held!.a.map((k, i) => k + d[i] * t) as Vec), `${name} ${what}`).toBeLessThan(what === "sip" ? 0.085 : 0.07);
    }
  });
  it("grip the cue the same whether it is drawn with them or with the table", () => {
    for (const name of names) { const f = figure(name), a = f.pose(person(POSES.shoot)), b = f.pose(person({ ...POSES.shoot, drawn: true })); expect(b.held).toBeNull(); expect(a.held).not.toBeNull(); expect(b.moves).toEqual(a.moves); }
  });
  it("narrow their eyes over a shot, shut one for a dart, and take a shot well or badly", () => {
    expect(expression(POSES.shoot, 5, 4).squint).toBeGreaterThan(0.6); expect(expression(POSES.stand, 5, 4).squint).toBeLessThan(0.1); expect(expression(POSES.dart, 5, 4).wink).toBeGreaterThan(0.8);
    const good = expression(POSES.cue, 5, 4, feeling(true, { foul: null, made: 1 }, null), 1), bad = expression(POSES.cue, 5, 4, feeling(true, { foul: null, made: 0 }, null), 1); expect(good.smile).toBeGreaterThan(0.6); expect(bad.grim).toBeGreaterThan(0.4); expect(expression(POSES.cue, 5, 4, 1, 5.1).smile).toBe(expression(POSES.cue, 5, 4).smile);
    for (let i = 0; i < 400; i++) for (const p of Object.values(POSES)) for (const v of Object.values(expression({ ...p, talk: i % 2 }, i * 0.37, i % 12, Math.sin(i), i % 5))) expect(v).toBeGreaterThanOrEqual(0), expect(v).toBeLessThanOrEqual(1);
  });
  it("shut their eyes when they blink", () => {
    for (const name of names) { const g = figure(name), gap = (blink: number) => { const { at } = g.pose({ ...person(POSES.stand), blink }); return far(at("REyeBlinkTop"), at("REyeBlinkBottom")); }; expect(gap(1), name).toBeLessThan(gap(0) * 0.5); }
  });
});
