import { describe, expect, it } from "vitest";
import { EyeView, REACH } from "../game/eye";
import { PHYS } from "../game/physics";

const { H } = PHYS;
describe("view from behind the cue", () => {
  it("lets the head move no further than half the short side", () => {
    expect(REACH).toBeCloseTo(H / 2);
    const lean = EyeView.prototype.leanBy, eye = { lean: { side: 0, up: 0 } } as EyeView;
    for (let i = 0; i < 50; i++) lean.call(eye, 0.1, 0.05);
    expect(Math.hypot(eye.lean.side, eye.lean.up)).toBeCloseTo(REACH);
    lean.call(eye, -0.1, 0); expect(eye.lean.side).toBeLessThan(REACH * 0.85);
  });
});
