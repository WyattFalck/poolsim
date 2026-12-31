import { describe, expect, it } from "vitest";
import { JUMP } from "../game/eye";
import { PHYS, World, makeBall, rack } from "../game/physics";
import { judge, newState } from "../game/rules";

const { W, H, R } = PHYS, y = H / 2;
const table = (...x: number[]) => new World(x.map((v, i) => makeBall(i, v, y)));
describe("jump shots", () => {
  it("leaves the cloth and comes back down", () => {
    const w = table(0.4); w.strike(0, 4.5, 0, 0, JUMP); let top = 0; while (w.moving && w.time < 40) { w.step(); top = Math.max(top, w.ball(0).z); }
    expect(top).toBeGreaterThan(2 * R); expect(top).toBeLessThan(0.3); expect(w.ball(0).z).toBe(0); expect(w.ball(0).on).toBe(true); expect(w.log.some((e) => e.type === "land")).toBe(true);
  });
  it("clears a ball in the way and hits the one behind", () => {
    const w = table(0.4, 0.75, 1.6); w.strike(0, 5, 0, 0, JUMP); w.run();
    expect(w.log.find((e) => e.type === "ball")).toMatchObject({ a: 0, b: 2 }); expect(w.log.some((e) => e.type === "ball" && e.b === 1 && e.a === 0 && w.log.indexOf(e) === 0)).toBe(false);
  });
  it("does not clear it when played softly or with a level cue", () => {
    for (const [v, lift] of [[1.2, JUMP], [5, 0]]) { const w = table(0.4, 0.75, 1.6); w.strike(0, v, 0, 0, lift); w.run(); expect(w.log.find((e) => e.type === "ball")).toMatchObject({ a: 0, b: 1 }); }
  });
  it("shows beforehand what it will hit", () => {
    const w = table(0.4, 0.75, 1.6), t = w.traceJump(0, 5, 0, 0, JUMP); expect(t.ball?.id).toBe(2); expect(t.x).toBeGreaterThan(1.5); expect(w.ball(0).x).toBe(0.4); expect(w.ball(0).z).toBe(0);
  });
  it("can fly off the table, which is a foul", () => {
    const w = table(1.7, 0.3); w.strike(0, 5.4, 0, 0, JUMP); w.run();
    expect(w.ball(0).on).toBe(false); expect(w.log.some((e) => e.type === "off" && e.a === 0)).toBe(true);
    const r = judge({ ...newState(), breaking: false }, w.log, [0, 1]); expect(r.foul).toBe("Cue ball off the table"); expect(r.hand).toBe("any"); expect(r.state.turn).toBe(1);
  });
  it("loses if the 8 ball leaves the table, and puts the 9 back", () => {
    const hit = (b: number) => ({ type: "ball" as const, a: 0, b, v: 1, x: 0, y: 0 }), off = (a: number) => ({ type: "off" as const, a, v: 1 });
    expect(judge({ ...newState(), breaking: false, groups: ["solids", "stripes"] }, [hit(8), off(8)], [0, 8, 9]).winner).toBe(1);
    const nine = judge({ ...newState(0, "nine"), breaking: false }, [hit(9), off(9)], [0, 9]); expect(nine.winner).toBeNull(); expect(nine.respot).toEqual([9]);
  });
  it("always ends with every ball at rest on the table, potted or on the floor", () => {
    let off = 0, longest = 0; const N = 500;
    for (let i = 0; i < N; i++) {
      const w = new World(i % 2 ? rack() : Array.from({ length: 16 }, (_, k) => makeBall(k, 0.12 + (k % 8) * 0.28 + Math.random() * 0.1, 0.15 + (k >> 3) * 0.6 + Math.random() * 0.15)));
      const c = w.ball(0); if (i % 2) { c.x = 0.1 + Math.random() * 1.3; c.y = R + Math.random() * (H - 2 * R); }
      w.strike(Math.random() * 6.283, 0.3 + Math.random() * 5.1, Math.random() * 0.6 - 0.3, Math.random() * 0.6 - 0.3, JUMP * Math.random()); w.run(60); longest = Math.max(longest, w.time);
      expect(w.moving, `shot ${i}`).toBe(false);
      for (const b of w.balls) {
        expect([b.x, b.y, b.z].every(Number.isFinite)).toBe(true);
        if (!b.on) { if (w.log.some((e) => e.type === "off" && e.a === b.id)) off++; else expect(w.log.some((e) => e.type === "pot" && e.a === b.id)).toBe(true); continue; }
        expect(b.z).toBe(0); expect(b.x > -0.06 && b.x < W + 0.06 && b.y > -0.06 && b.y < H + 0.06, `shot ${i} ball ${b.id} at ${b.x} ${b.y}`).toBe(true);
        for (const o of w.balls) if (o.on && o.id > b.id) expect(Math.hypot(o.x - b.x, o.y - b.y), `shot ${i}: ${b.id} and ${o.id}`).toBeGreaterThan(2 * R - 0.001);
      }
    }
    console.log("off the table", off, "in", N, "shots; longest", longest.toFixed(1), "s");
  }, 60000);
});
