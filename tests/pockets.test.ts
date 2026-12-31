import { describe, expect, it } from "vitest";
import { PHYS, POCKETS, makeBall } from "../game/physics";
import { PocketPiles } from "../game/pockets";

describe("pockets", () => {
  it.each([1, 3, 7, 15])("keeps %i potted balls in the pocket, at rest and not overlapping", (n) => {
    const piles = new PocketPiles(), p = POCKETS[0];
    for (let i = 0; i < n; i++) {
      piles.drop(makeBall(i + 1, p.x + 0.04, p.y + 0.03), 0, -2, -1.5);
      for (let t = 0; t < 60; t++) piles.update(1 / 60);
    }
    for (let t = 0; t < 240; t++) piles.update(1 / 60);
    const before = piles.balls.map((b) => [b.ball.x, b.ball.y, b.z]);
    piles.update(1 / 60);
    expect(piles.busy).toBe(false);
    piles.balls.forEach((a, i) => {
      expect(Math.hypot(a.ball.x - p.x, a.ball.y - p.y)).toBeLessThan(0.066 - PHYS.R + 0.003);
      expect(a.z).toBeLessThan(0);
      expect(Math.hypot(a.ball.x - before[i][0], a.ball.y - before[i][1], a.z - before[i][2])).toBeLessThan(1e-4);
      for (const b of piles.balls.slice(i + 1)) expect(Math.hypot(a.ball.x - b.ball.x, a.ball.y - b.ball.y, a.z - b.z)).toBeGreaterThan(2 * PHYS.R * 0.93);
    });
  });

  it("swings the net when a ball lands, then lets it hang still, a little lower", () => {
    const piles = new PocketPiles(), p = POCKETS[0], net = piles.nets[0];
    let swing = 0, stretch = 0;
    piles.drop(makeBall(1, p.x + 0.04, p.y + 0.03), 0, -2, -1.5);
    for (let t = 0; t < 60; t++) { piles.update(1 / 60); swing = Math.max(swing, Math.hypot(net.x, net.y)); stretch = Math.max(stretch, net.z); }
    expect(swing).toBeGreaterThan(0.005);
    expect(stretch).toBeGreaterThan(0.006);
    for (let t = 0; t < 240; t++) piles.update(1 / 60);
    expect(Math.hypot(net.vx, net.vy, net.vz)).toBeLessThan(1e-4);
    expect(net.z).toBeCloseTo(0.003, 4);
    expect(piles.nets[3].x).toBe(0);                                  // the other nets never moved
  });

  it("hands back a ball that returns to play", () => {
    const piles = new PocketPiles();
    piles.drop(makeBall(0, 0, 0), 0, 0, 0); piles.drop(makeBall(3, 0, 0), 0, 0, 0); piles.take(0);
    expect(piles.balls.map((b) => b.ball.id)).toEqual([3]);
  });
});
