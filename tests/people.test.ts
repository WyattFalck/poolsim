import { describe, expect, it } from "vitest";
import { cueLine } from "../game/eye";
import { Opponent, TEXELS, fill, OPPONENT, joint, nearestOnWalkway, outside, shooting, walkway, type Shot3, type Vec } from "../game/people";
import { PHYS } from "../game/physics";

const { W, H } = PHYS, far = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const shot = (x: number, y: number, dir: number): Shot3 => { const { tip, along } = cueLine({ x, y }, dir, 0, 0, 0); return { ball: [x, y, 0], dir, tip, butt: [0, 1, 2].map((i) => tip[i] + along[i] * PHYS.CUE) as Vec }; };

describe("people", () => {
  it("keeps bones the same length, in reach or not", () => {
    for (const c of [[0.3, 0.1, -0.2], [2, 0, 0], [0.02, 0, 0]] as Vec[]) { const [j, end] = joint([0, 0, 0], c, 0.29, 0.31, [0, 0, -1]); expect(far([0, 0, 0], j)).toBeCloseTo(0.29); expect(far(j, end)).toBeCloseTo(0.31); }
  });
  it("walks round outside the table", () => {
    for (let s = -3; s < 15; s += 0.1) { const p = walkway(s); expect(Math.abs(p.x - W / 2) > 1.6 || Math.abs(p.y - H / 2) > 1.0).toBe(true); expect(far([p.x, p.y, 0], [walkway(nearestOnWalkway(p.x, p.y)).x, walkway(nearestOnWalkway(p.x, p.y)).y, 0])).toBeLessThan(0.06); }
  });
  it("stands off the table for any shot", () => {
    for (let x = 0.05; x < W; x += 0.35) for (let y = 0.05; y < H; y += 0.25) for (let a = -3; a < 3.2; a += 0.4) {
      const s = shot(x, y, a), p = shooting(s.ball, a, s.tip, s.butt);
      const off = (v: { x: number; y: number }, lap: number) => Math.abs(v.x - W / 2) > 1.26 - lap || Math.abs(v.y - H / 2) > 0.70 - lap, far = Math.max(outside(s.ball, a), outside([x + Math.sin(a) * 0.29, y - Math.cos(a) * 0.29, 0], a)) > 1.6;
      expect(off(p, far ? 0.13 : 0), `${x} ${y} ${a}`).toBe(true);                       // lying across the rail only at a full stretch
      for (const f of p.feet) expect(off({ x: f[0], y: f[1] }, 0.10), `foot ${x} ${y} ${a}`).toBe(true);      // no further in than the overhang expect(outside(s.ball, a)).toBeGreaterThan(0);
    }
  });
  it("gets down on the shot in the time it says", () => {
    for (const [x, y, a] of [[0.4, 0.5, 0], [2, 0.3, 3], [1.1, 0.9, -1.5], [1.1, 0.2, 1.5]]) {
      const o = new Opponent(), s = shot(x, y, a), need = o.timeTo(s); let t = 0;
      while (o.low < 1 && t < 9) { o.update(1 / 60, t, s, true, 0, { x, y }); t += 1 / 60; }
      expect(t).toBeLessThan(need + 0.8); 
    }
  });
  it("keeps the cue clear of the body, with the elbow out to the side", () => {
    const row = new Float32Array(TEXELS * 4), at = (i: number): Vec => [row[i * 4], row[i * 4 + 1], row[i * 4 + 2]];
    for (let x = 0.05; x < W; x += 0.3) for (let y = 0.05; y < H; y += 0.2) for (let a = -3; a < 3.2; a += 0.35) {
      const s = shot(x, y, a), pose = shooting(s.ball, a, s.tip, s.butt); fill(row, 0, { pose, outfit: OPPONENT.blue, light: [0, 0, 1, 1] });
      const name = [x, y, a].map((v) => v.toFixed(2)).join(" "), hip = at(0), neck = at(2);
      let gap = 9; for (let i = 0; i <= 20; i++) for (let j = 0; j <= 60; j++) { const p = [0, 1, 2].map((k) => hip[k] + (neck[k] - hip[k]) * i / 20) as Vec, q = [0, 1, 2].map((k) => s.tip[k] + (s.butt[k] - s.tip[k]) * j / 60) as Vec; gap = Math.min(gap, far(p, q)); }
      expect(gap, name).toBeGreaterThan(0.12);
      const hand = at(9), elbow = at(7), grip = Math.min(...Array.from({ length: 61 }, (_, j) => far(hand, [0, 1, 2].map((k) => s.tip[k] + (s.butt[k] - s.tip[k]) * j / 60) as Vec)));
      expect(grip, name).toBeLessThan(0.05);
      const out = (p: Vec, q: Vec) => -(p[0] - q[0]) * Math.sin(a) + (p[1] - q[1]) * Math.cos(a);
      // out to the side, above the hand and behind for any shot within easy reach; at a stretch the arm has to go forward
      if (Math.max(outside(s.ball, a), outside([x + Math.sin(a) * 0.29, y - Math.cos(a) * 0.29, 0], a)) > 1.2) continue;
      expect(out(elbow, hand), name).toBeGreaterThan(0.1); expect(elbow[2], name).toBeGreaterThan(hand[2]);
      expect((elbow[0] - at(5)[0]) * Math.cos(a) + (elbow[1] - at(5)[1]) * Math.sin(a), name).toBeLessThan(0);     // not poking forwards
    }
  });
});
