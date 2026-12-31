import { describe, expect, it } from "vitest";
import { Room } from "../game/npc";
import { BOARD, LANES } from "../game/rooms";

describe("darts in the bar", () => {
  it("stay in the board until someone comes to take them out", () => {
    const room = new Room("blue"); let full = 0, cleared = 0, was = [0, 0];
    for (let i = 0; i < 8000; i++) {
      room.update(0.05);
      room.stuck.forEach((s, n) => {
        for (const v of s) { expect(v[0]).toBe(BOARD); expect(Math.hypot(v[1] - LANES[n], v[2] - 0.93)).toBeLessThan(0.2); }
        if (s.length < was[n]) { expect(room.lanes[n].some((p) => p.x > 5.3), "someone is at the board").toBe(true); if (!s.length) cleared++; }
        if (s.length === 3 && was[n] < 3) full++;
        was[n] = s.length;
      });
    }
    expect(full).toBeGreaterThan(3); expect(Math.abs(full - cleared)).toBeLessThanOrEqual(2);
  }, 30000);
});
