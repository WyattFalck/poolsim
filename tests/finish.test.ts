import { describe, expect, it } from "vitest";
import { wobble } from "../game/finish";
import { beams } from "../game/scenery";
import { stand } from "../game/people";

describe("film stage", () => {
  it("moves the picture by less than a pixel, evenly in all directions", () => {
    const all = Array.from({ length: 16 }, (_, i) => wobble(i));
    for (const k of [0, 1]) { expect(Math.max(...all.map((v) => Math.abs(v[k])))).toBeLessThanOrEqual(0.5); expect(Math.abs(all.reduce((s, v) => s + v[k], 0) / 16)).toBeLessThan(0.05); }
    expect(new Set(all.map(String)).size).toBe(16);
  });
  it("has a sound list of lamps for each place", () => {
    for (const place of ["blue", "green", "ice"] as const) { const l = beams(place); expect(l.length).toBeLessThanOrEqual(24); for (const v of l) { expect(v).toHaveLength(11); expect(Math.hypot(v[7], v[8], v[9])).toBeCloseTo(1, 1); } }
  });
  it("chalks the cue at its tip, without letting go of it", () => {
    const p = stand(0, 0, 0, 2.5, 0, { hold: "cue" }), tip = p.cue[0], left = p.hands[0], far = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]));
    expect(far(left, tip)).toBeLessThan(0.05); const on = [0, 1, 2].map((i) => tip[i] + (p.cue[1][i] - tip[i]) * 0.42); expect(far(p.hands[1], on)).toBeLessThan(0.02);
  });
});
