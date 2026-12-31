import { describe, expect, it } from "vitest";
import { aimOffset, drawBack, planAim } from "../game/aim";

describe("the computer's aiming", () => {
  it("takes about as long as a person and ends exactly on the shot", () => {
    for (let i = 0; i < 300; i++) {
      const r = planAim(2, i % 3 ? null : -1, (i % 11) / 10);
      expect(r.shoot).toBeGreaterThan(3.5);
      expect(r.shoot).toBeLessThan(11);
      expect(aimOffset(r, 0)).toBe(2);
      expect(aimOffset(r, r.pull)).toBeCloseTo(0, 12);
      expect(drawBack(r, r.pull)).toBe(0);
      expect(drawBack(r, r.shoot)).toBe(1);
    }
  });
  it("turns smoothly, without jumps", () => {
    const r = planAim(3, -2, 1);
    for (let t = 0; t < r.shoot; t += 0.01) expect(Math.abs(aimOffset(r, t + 0.01) - aimOffset(r, t))).toBeLessThan(0.15);
  });
});
