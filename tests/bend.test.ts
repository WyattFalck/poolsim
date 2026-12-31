import { describe, expect, it } from "vitest";
import { cueLine } from "../game/eye";
import { between, nearestOnWalkway, shooting, stand, walkway, type Pose, type Vec } from "../game/people";
import { PHYS } from "../game/physics";

const { W, H } = PHYS, EDGE = 0.14, TOP = 0.0495;
/** How far a place is sunk in the table: the wood round the edge, and the cloth inside it. */
const sunk = (p: Vec, thick: number) => { const out = Math.max(-p[0], p[0] - W, -p[1], p[1] - H); return out > EDGE - 0.004 ? 0 : Math.max(0, (out > 0.05 ? TOP : out > 0 ? 0.035 + 0.17 * out : 0) + thick - p[2]); };
const cueSunk = (p: Pose) => { let worst = 0; for (let i = 0; i <= 80; i++) { const k = i / 80, at = [0, 1, 2].map((j) => p.cue[0][j] + (p.cue[1][j] - p.cue[0][j]) * k) as Vec; worst = Math.max(worst, sunk(at, 0.0068 + 0.0082 * k)); } return worst; };

describe("getting down on a shot, and up again", () => {
  it("keeps the cue and both hands out of the table all the way", () => {
    const bad: string[] = []; let all = 0, cue = 0, hand = 0, slip = 0;
    for (let x = 0.05; x < W; x += 0.27) for (let y = 0.05; y < H; y += 0.17) for (let a = -3; a < 3.2; a += 0.31) {
      const { tip, along } = cueLine({ x, y }, a, 0, 0, 0), over = shooting([x, y, 0], a, tip, [0, 1, 2].map((i) => tip[i] + along[i] * PHYS.CUE) as Vec), from = walkway(nearestOnWalkway(over.x, over.y));
      for (const t0 of [1, 7]) { const up = stand(from.x, from.y, a, t0, 4, { hold: "cue" }); let last: Pose | null = null;
        for (let k = 0; k <= 40; k++) for (const p of [between(up, over, k / 40), between(over, up, 1 - k / 40)]) {
          all++; const c = cueSunk(p), h = Math.max(sunk(p.hands[0], 0.004), sunk(p.hands[1], 0.004)); cue = Math.max(cue, c); hand = Math.max(hand, h); if (c > 0.004 || h > 0.004) bad.push(`${x.toFixed(2)} ${y.toFixed(2)} ${a.toFixed(2)} low ${k / 40}: cue ${c.toFixed(3)} hand ${h.toFixed(3)}`);
          if (last && k) slip = Math.max(slip, ...p.cue.map((v, i) => Math.hypot(...v.map((q, j) => q - last!.cue[i][j])))); last = p;
        }
      }
    }
    if ((globalThis as { process?: { env: Record<string, string> } }).process?.env.SHOW) console.log(`${bad.length} of ${all}; cue ${cue}, hand ${hand}, most in a step ${slip}\n` + bad.filter((_, i) => i % Math.ceil(bad.length / 25) === 0).join("\n"));
    expect(bad.length, bad.slice(0, 8).join("\n")).toBe(0); expect(slip).toBeLessThan(0.21);
  });
});
