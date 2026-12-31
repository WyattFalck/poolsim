import { describe, expect, it } from "vitest";
import { BREAKS, Break } from "../game/breaks";
import { Room } from "../game/npc";
import { ASIDE, FIDGETS, OPPONENT, TEXELS, Opponent, expression, fidget, fill, stand, walkway, type Pose, type Vec } from "../game/people";
import { PHYS } from "../game/physics";
import type { TableStyle } from "../game/tables";

const { W, H } = PHYS, far = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), row = new Float32Array(TEXELS * 4);
const sound = (pose: Pose) => { fill(row, 0, { pose, outfit: OPPONENT.blue, light: [0, 0, 1, 1] }); expect(row.every(Number.isFinite)).toBe(true); if (pose.hold === "cue") expect(Math.abs(far(...pose.cue) - PHYS.CUE)).toBeLessThan(0.12); };
const from = (s: number) => { const p = walkway(s, ASIDE), dir = Math.atan2(H / 2 - p.y, W / 2 - p.x); return { ...p, dir, pose: stand(p.x, p.y, dir, 0, 4, { hold: "cue" }) }; };

describe("the opponent while you keep potting", () => {
  for (const place of Object.keys(BREAKS) as TableStyle[]) for (const kind of BREAKS[place]) it(`goes for a ${kind} in the ${place} room and comes back when called`, () => {
    const room = new Room(place); let slowest = 0;
    for (const call of [0, 0.5, 1.5, 3, 4, 5, 7, 9, 12, 16, 25, 200]) for (const start of [0.5, 4, 7]) {
      const b = new Break(room, kind, from(start), OPPONENT[place]); room.guest = b.who; let was = { x: b.who.x, y: b.who.y }, t = 0, at = -1;
      for (; !b.done && t < 260; t += 0.05) {
        if (t >= call && !b.wanted) { b.wanted = true; at = t; }
        room.update(0.05); b.update(); sound(b.who.pose); const n = b.who, step = Math.hypot(n.x - was.x, n.y - was.y); expect(step, `${call} ${t}`).toBeLessThan(0.55); was = { x: n.x, y: n.y };
        expect(Math.abs(n.x - W / 2) < 1.24 && Math.abs(n.y - H / 2) < 0.68, "in the table").toBe(false);
        if (b.cue) { expect(n.pose.hold).not.toBe("cue"); expect(b.cue[1][2]).toBeGreaterThan(-0.8); }
      }
      expect(b.done, `${call}`).toBe(true); expect(b.cue).toBeNull(); expect(b.who.pose.hold).toBe("cue"); if (at >= 0) slowest = Math.max(slowest, t - at);
      expect([...room.taken.values()].includes(b.who)).toBe(false); expect(room.orders.some((o) => o.who === b.who)).toBe(false); room.guest = null;
    }
    expect(slowest).toBeLessThan(8);
  }, 60000);
  it("sits on a stool at the bar with a drink", () => {
    const room = new Room("blue"), b = new Break(room, "stool", from(7), OPPONENT.blue); let sat = 0, sips = 0, leant = 0;
    for (let t = 0; t < 60; t += 0.05) { room.update(0.05); b.update(); const p = b.who.pose; if (b.cue) leant++; if (Math.abs(b.who.x + 1.62) < 0.01 && p.hold === "glass") { sat++; sips = Math.max(sips, p.sip ?? 0); expect(Math.cos(Math.atan2(H / 2 - b.who.y, W / 2 - b.who.x) - b.who.dir)).toBeGreaterThan(0.95); } }
    expect(sat).toBeGreaterThan(400); expect(sips).toBeGreaterThan(0.95); expect(leant).toBeGreaterThan(sat);
  }, 30000);
  it("looks over at the table every 10 to 25 seconds", () => {
    for (const place of Object.keys(BREAKS) as TableStyle[]) for (const kind of BREAKS[place]) for (let k = 0; k < 4; k++) {
      const room = new Room(place), ball = { x: 0.4, y: 0.3 }, b = new Break(room, kind, from(4), OPPONENT[place], () => ball), began = room.time; let last = began, was = b.checked;
      for (let t = 0; t < 120 && !b.done; t += 0.05) {
        room.update(0.05); b.update(); const p = b.who.pose, since = room.time - b.checked;
        if (b.checked !== was) { was = b.checked; expect(b.checked - last, kind).toBeGreaterThan(9.9); expect(b.checked - last, kind).toBeLessThan(25.1); last = b.checked; }
        if (since > 1.8 && since < 2.3 && was > began) expect(Math.cos(Math.atan2(ball.y - p.y, ball.x - p.x) - Math.atan2(p.look[1], p.look[0])), `${kind} ${since}`).toBeGreaterThan(0.9);
      }
    }
  }, 60000);
  it("fidgets when left standing, and stops for a shot", () => {
    const o = new Opponent(), base = o.update(0.05, 0, null, false, o.where, { x: 1, y: 0.5 }); let moved = 0, open = 0;
    for (const what of FIDGETS) for (const much of [0.3, 1]) { const p = fidget(base, what, much, 3); sound(p); open = Math.max(open, expression(p, 3, 4).open); }
    for (let t = 0; t < 120; t += 0.05) { const p = o.update(0.05, t, null, false, o.where, { x: 1, y: 0.5 }), plain = stand(o.x, o.y, o.dir, t, 4, { hold: "cue" }); sound(p); if (far(p.hands[0], plain.hands[0]) > 0.15) moved++; }
    expect(open).toBeGreaterThan(0.8); expect(moved).toBeGreaterThan(300); expect(moved).toBeLessThan(1900);
  });
});
