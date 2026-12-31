import { describe, expect, it } from "vitest";
import { PHYS, POCKETS, World, makeBall, rack } from "../game/physics";

const { W, H, R, G, MU_SLIDE, MU_ROLL } = PHYS;
const two = (x: number, y: number, ox: number, oy: number) => new World([makeBall(0, x, y), makeBall(1, ox, oy)]);
const energy = (w: World) =>
  w.balls.reduce((s, b) => s + b.vx ** 2 + b.vy ** 2 + 0.4 * R * R * (b.wx ** 2 + b.wy ** 2 + b.wz ** 2), 0);
function untilHit(w: World) {
  while (!w.log.length && w.moving) w.step();
  return w;
}

describe("cloth", () => {
  it("lets a stunned ball slide, then roll at 5/7 of its speed", () => {
    const w = new World([makeBall(0, 0.2, H / 2)]);
    w.strike(0, 2);
    const t = (2 * 2) / (7 * MU_SLIDE * G);
    while (w.time < t + 0.002) w.step();
    expect(Math.abs(w.ball(0).vx - 10 / 7)).toBeLessThan(0.01);
  });

  it("stops a rolling ball after v^2 / (2 mu g)", () => {
    const w = new World([makeBall(0, 0.2, H / 2)]);
    w.strike(0, 0.55, 0, 0.4);
    w.run();
    expect(Math.abs(w.ball(0).x - 0.2 - 0.55 ** 2 / (2 * MU_ROLL * G))).toBeLessThan(0.01);
  });
});

describe("collisions", () => {
  const travelAfterHit = (top: number) => {
    const w = two(0.5, H / 2, 0.8, H / 2);
    w.strike(0, 2, 0, top);
    const x = untilHit(w).ball(0).x;
    for (let i = 0; i < 200; i++) w.step();
    return w.ball(0).x - x;
  };
  it("follows with topspin", () => expect(travelAfterHit(0.4)).toBeGreaterThan(0.08));
  it("draws back with backspin", () => expect(travelAfterHit(-0.45)).toBeLessThan(-0.08));

  it("stops the cue ball dead on a close stun shot", () => {
    const w = two(0.5, H / 2, 0.5 + 2 * R + 0.01, H / 2);
    w.strike(0, 2);
    expect(Math.abs(untilHit(w).ball(0).vx)).toBeLessThan(0.08);
  });

  it("parts the balls at about 90 degrees on a half-ball stun", () => {
    const w = two(0.5, H / 2, 0.7, H / 2 + R);
    w.strike(0, 3);
    const [a, b] = untilHit(w).balls;
    const cos = (a.vx * b.vx + a.vy * b.vy) / Math.hypot(a.vx, a.vy) / Math.hypot(b.vx, b.vy);
    expect(Math.abs((Math.acos(cos) * 180) / Math.PI - 90)).toBeLessThan(6);
  });

  it("sends right-hand side to the player's right off a cushion", () => {
    const w = new World([makeBall(0, W - 0.5, H / 2)]);
    w.strike(0, 2, 0.45, 0);
    untilHit(w);
    for (let i = 0; i < 50; i++) w.step();
    expect(w.ball(0).vx).toBeLessThan(0);
    expect(w.ball(0).vy).toBeGreaterThan(0.2);
  });

  it("never adds energy, and keeps momentum between balls", () => {
    const rnd = (n: number) => (Math.random() * 2 - 1) * n;
    let gain = 0, drift = 0;
    for (let i = 0; i < 3000; i++) {
      const q = Math.random() * 7, a = makeBall(0, 1, 0.5), b = makeBall(1, 1 + 2 * R * Math.cos(q), 0.5 + 2 * R * Math.sin(q));
      for (const c of [a, b]) Object.assign(c, { vx: rnd(3), vy: rnd(3), wx: rnd(100), wy: rnd(100), wz: rnd(100) });
      if ((b.x - a.x) * (b.vx - a.vx) + (b.y - a.y) * (b.vy - a.vy) < 0) {
        const w = new World([a, b]), e = energy(w), p = a.vx + b.vx;
        w.collideBalls(a, b);
        gain = Math.max(gain, energy(w) - e);
        drift = Math.max(drift, Math.abs(a.vx + b.vx - p));
      }
      const c = { ...makeBall(0, 1, R), vx: rnd(3), vy: -Math.random() * 5, wx: rnd(100), wy: rnd(100), wz: rnd(100) };
      const v = new World([c]), f = energy(v);
      v.collideRail(c, 0, 1);
      gain = Math.max(gain, energy(v) - f);
    }
    expect(gain).toBeLessThan(1e-9);
    expect(drift).toBeLessThan(1e-9);
  });
});

describe("table", () => {
  it.each(POCKETS.map((p, i) => [i, p] as const))("takes a straight shot in pocket %i", (i, p) => {
    const x = p.ax - p.ux * 0.4, y = p.ay - p.uy * 0.4, w = two(x - p.ux * 0.2, y - p.uy * 0.2, x, y);
    w.strike(Math.atan2(p.uy, p.ux), 1.8, 0, -0.1);
    w.run();
    expect(w.log).toContainEqual(expect.objectContaining({ type: "pot", a: 1, pocket: i }));
  });

  it("runs a ball along the rail past the side pocket and into the corner", () => {
    const w = new World([makeBall(0, 0.3, R + 0.001)]);
    w.strike(0, 2.5, 0, 0.4);
    w.run();
    expect(w.log.find((e) => e.type === "pot")).toMatchObject({ pocket: 2 });
  });

  it("settles 100 breaks with every ball in bounds, none overlapping, and a real spread", () => {
    let toRail = 0;
    for (let i = 0; i < 100; i++) {
      const w = new World(rack());
      w.strike((Math.random() - 0.5) * 0.02, 8.7);
      w.run(60);
      expect(w.moving).toBe(false);
      const on = w.balls.filter((b) => b.on), m = 0.06 - R;
      for (const a of on) {
        expect(a.x > -m && a.x < W + m && a.y > -m && a.y < H + m).toBe(true);
        for (const b of on) if (a.id < b.id) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(2 * R - 1e-4);
      }
      toRail += new Set(w.log.filter((e) => e.type === "rail" && e.a).map((e) => e.a)).size;
    }
    expect(toRail / 100).toBeGreaterThan(8);
  });

  it("spots an 8 ball that hangs in a pocket", () => {
    const w = new World([makeBall(0, 1, 0.5), makeBall(8, 2.2, 0.001)]);
    expect(w.inJaws(8)).toBe(true);
    w.spot(8);
    expect(w.inJaws(8)).toBe(false);
    expect(w.ball(8)).toMatchObject({ x: W * 0.75, y: H / 2, on: true });
    Object.assign(w.ball(8), { x: 0.4, y: R });               // against a cushion is not in a pocket
    expect(w.inJaws(8)).toBe(false);
  });

  it("ends the aiming line at a pocket, cushion or ball, whatever the angle", () => {
    const w = new World([makeBall(0, 0.7, 0.4)]);
    POCKETS.forEach((p) => {
      const at = w.trace(Math.atan2(p.ay - 0.4, p.ax - 0.7));
      expect(Math.hypot(at.x - p.x, at.y - p.y)).toBeCloseTo(p.r, 3);
    });
    for (let a = 0; a < 2 * Math.PI; a += 0.002) {
      const at = w.trace(a);
      expect(at.x).toBeGreaterThan(-0.05); expect(at.x).toBeLessThan(PHYS.W + 0.05);
      expect(at.y).toBeGreaterThan(-0.05); expect(at.y).toBeLessThan(PHYS.H + 0.05);
    }
    w.balls.push(makeBall(3, 1.0, 0.4));
    expect(w.trace(0).ball?.id).toBe(3);
  });
});
