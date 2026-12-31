import { afterEach, describe, expect, it } from "vitest";
import { PHYS, World, makeBall, rack } from "../game/physics";
import { TABLES, setSurface, type TableStyle } from "../game/tables";

const names = Object.keys(TABLES) as TableStyle[];
afterEach(() => setSurface("blue"));

/** Distance a 1 m/s rolling ball travels, cushions included. */
function roll(t: TableStyle) {
  setSurface(t);
  const w = new World([makeBall(0, 0.3, 0.56)]);
  w.strike(0, 1);
  let d = 0;
  while (w.moving) { const b = w.ball(0), x = b.x; w.step(); d += Math.abs(b.x - x); }
  return d;
}

describe("table styles", () => {
  it("makes ice far more slippery than cloth, and tournament cloth a little faster", () => {
    const blue = roll("blue");
    expect(roll("ice")).toBeGreaterThan(1.4 * blue);
    expect(roll("green")).toBeGreaterThan(blue);
  });
  it("puts everything back for the next table", () => {
    const before = { ...PHYS };
    setSurface("ice"); expect(PHYS.MU_SLIDE).toBe(0.025);
    setSurface("blue"); expect(PHYS).toEqual(before);
  });
  it.each(names)("lets every ball come to rest on the table or in a pocket: %s", (t) => {
    setSurface(t);
    const w = new World(rack());
    w.strike(0.01, PHYS.V_MAX); w.run(120);
    expect(w.moving).toBe(false);
    for (const b of w.balls) if (b.on) { expect(b.x).toBeGreaterThan(-0.06); expect(b.x).toBeLessThan(PHYS.W + 0.06); }
  });
});
