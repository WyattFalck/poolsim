import { describe, expect, it } from "vitest";
import type { ShotEvent } from "../game/physics";
import { World, makeBall, rackFor } from "../game/physics";
import { TARGET, judge, legalTargets, newState, tidy, type State } from "../game/rules";

const hit = (b: number): ShotEvent => ({ type: "ball", a: 0, b, v: 1, x: 0, y: 0 });
const rail = (a: number, x = 0.6, jaw = false): ShotEvent => ({ type: "rail", a, v: 1, x, y: 0.03, jaw });
const pot = (a: number, pocket = 0): ShotEvent => ({ type: "pot", a, pocket, v: 1, x: 0, y: 0, vx: 0, vy: 0 });
const open: State = { turn: 0, groups: [null, null], breaking: false };
const solids: State = { turn: 0, groups: ["solids", "stripes"], breaking: false };
const full = [...Array(16).keys()], onEight = [0, 8, 9];

describe("rules", () => {
  it("sets groups on the first pot and keeps the turn", () => {
    const r = judge(open, [hit(9), pot(9)], full);
    expect(r).toMatchObject({ foul: null, assigned: "stripes", state: { turn: 0, groups: ["stripes", "solids"] } });
  });

  it.each([
    ["wrong ball first", [hit(9), rail(9)]],
    ["no cushion after contact", [hit(1)]],
    ["cue ball potted", [hit(1), rail(1), pot(0)]],
    ["no ball hit", [rail(0)]],
  ])("calls a foul: %s", (_, log) => {
    const r = judge(solids, log, full);
    expect(r.foul).toBeTruthy();
    expect(r).toMatchObject({ hand: "any", state: { turn: 1 } });
  });

  it("ends the turn when only the other group drops", () => {
    expect(judge(solids, [hit(1), pot(9)], full)).toMatchObject({ foul: null, state: { turn: 1 } });
  });

  it("decides the game on the 8 ball", () => {
    expect(judge(solids, [hit(1), pot(8)], full).winner).toBe(1);
    expect(judge(solids, [hit(8), pot(8)], onEight).winner).toBe(0);
    expect(judge(solids, [hit(8), pot(8), pot(0)], onEight).winner).toBe(1);
  });

  it("respots the 8 on the break and reracks a weak break", () => {
    const breaking = { ...open, breaking: true };
    expect(judge(breaking, [hit(1), pot(8)], full)).toMatchObject({ respot: [8], winner: null });
    expect(judge(breaking, [hit(1), rail(1)], full)).toMatchObject({ rerack: true, state: { turn: 1, breaking: true } });
  });

  it("counts only the called pocket when pockets are called", () => {
    const call = { pocket: 2, bankEight: false };
    expect(judge(solids, [hit(1), pot(1, 2)], full, call)).toMatchObject({ foul: null, state: { turn: 0 } });
    expect(judge(solids, [hit(1), pot(1, 3)], full, call)).toMatchObject({ foul: null, text: "Not the called pocket", state: { turn: 1 } });
    expect(judge(open, [hit(9), pot(9, 3)], full, call).state.groups).toEqual([null, null]);
    expect(judge(open, [hit(9), pot(1, 3), pot(9, 2)], full, call).state.groups[0]).toBe("stripes");
    expect(judge(solids, [hit(8), pot(8, 2)], onEight, call).winner).toBe(0);
    expect(judge(solids, [hit(8), pot(8, 3)], onEight, call).winner).toBe(1);
  });

  it("wants the 8 ball banked on hard", () => {
    const call = { pocket: 0, bankEight: true }, play = (...log: ShotEvent[]) => judge(solids, log, onEight, call).winner;
    expect(play(hit(8), rail(8), pot(8))).toBe(0);
    expect(play(hit(8), pot(8))).toBe(1);
    expect(play(rail(0), hit(8), pot(8))).toBe(1);            // the cue ball's cushion is not the 8's
    expect(play(hit(8), rail(8, 0.6, true), pot(8))).toBe(1); // rattling in the jaws
    expect(play(hit(8), rail(8, 0.1), pot(8))).toBe(1);       // brushing the rail beside the pocket
    expect(judge(solids, [hit(1), rail(1), pot(1, 0)], full, call).state.turn).toBe(0);
  });
});

describe("nine-ball", () => {
  const nine: State = { ...newState(0, "nine"), breaking: false }, on = [0, 3, 5, 9];
  it("racks nine balls with the 1 in front and the 9 in the middle", () => {
    const b = rackFor("nine");
    expect(b.map((k) => k.id).sort((x, y) => x - y)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const objects = b.filter((k) => k.id), front = objects.reduce((x, y) => (y.x < x.x ? y : x)), mid = objects.reduce((s, k) => s + k.x / 9, 0);
    expect(front.id).toBe(1);
    expect(Math.hypot(b.find((k) => k.id === 9)!.x - mid, b.find((k) => k.id === 9)!.y - 0.56)).toBeLessThan(0.001);
  });
  it("must hit the lowest ball first, and may pot any", () => {
    expect(legalTargets(nine, on)).toEqual([3]);
    expect(judge(nine, [hit(3), pot(5)], on)).toMatchObject({ foul: null, made: 1, state: { turn: 0 } });
    expect(judge(nine, [hit(5), pot(5)], on)).toMatchObject({ foul: "The 3 had to be hit first", hand: "any", state: { turn: 1 } });
  });
  it("is won by the 9, even early or on the break, but not on a foul", () => {
    expect(judge(nine, [hit(3), pot(9)], on).winner).toBe(0);
    expect(judge(newState(1, "nine"), [hit(1), pot(9)], full.slice(0, 10)).winner).toBe(1);
    expect(judge(nine, [hit(3), pot(9), pot(0)], on)).toMatchObject({ winner: null, respot: [9], state: { turn: 1 } });
  });
});

describe("straight pool", () => {
  const at = (a: number, b: number): State => ({ ...newState(0, "straight"), breaking: false, scores: [a, b] }), call = { pocket: 2, bankEight: false };
  it("scores every ball when one drops in the called pocket", () => {
    expect(judge(at(4, 0), [hit(8), pot(8, 2), pot(12, 5)], full, call)).toMatchObject({ made: 2, respot: [], state: { turn: 0, scores: [6, 0] } });
  });
  it("puts balls back after a miss or foul, and takes a point for a foul", () => {
    expect(judge(at(4, 0), [hit(8), pot(8, 1)], full, call)).toMatchObject({ made: 0, respot: [8], text: "Not the called pocket", state: { turn: 1, scores: [4, 0] } });
    expect(judge(at(0, 0), [hit(8), pot(8, 2), pot(0)], full, call)).toMatchObject({ respot: [8], hand: "kitchen", state: { turn: 1, scores: [-1, 0] } });
    expect(judge(at(3, 0), [hit(8)], full, call)).toMatchObject({ hand: null, state: { turn: 1, scores: [2, 0] } });
    expect(judge(newState(0, "straight"), [hit(8)], full)).toMatchObject({ state: { scores: [-2, 0] } });
  });
  it("is won at the target", () => {
    expect(judge(at(TARGET - 1, 9), [hit(8), pot(8, 2)], full, call).winner).toBe(0);
  });
  it("racks fourteen again round the last ball, moving what is in the way", () => {
    for (const [cue, last] of [[[0.5, 0.5], [1, 0.3]], [[1.8, 0.56], [1.78, 0.6]], [[0.56, 0.56], [1.78, 0.56]]]) {
      const w = new World(rackFor("straight")), r = judge(at(5, 0), [hit(3), pot(3, 2)], [0, 3, 7], call);
      expect(r.refill).toBe(true);
      for (const b of w.balls) b.on = b.id === 0 || b.id === 7;
      Object.assign(w.ball(0), { x: cue[0], y: cue[1] }); Object.assign(w.ball(7), { x: last[0], y: last[1] });
      const hand = tidy(w, r);
      expect(hand).toBe(cue[0] > 1 ? "kitchen" : null);
      expect(w.balls.every((b) => b.on)).toBe(true);
      const shown = w.balls.filter((b) => b.id || !hand);
      shown.forEach((a, i) => shown.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.05714)));
    }
  });
  it("finds room to spot every ball at once", () => {
    const w = new World([makeBall(0, 0.3, 0.3), ...Array.from({ length: 15 }, (_, i) => makeBall(i + 1, 0, 0))]);
    for (const b of w.balls) if (b.id) b.on = false;
    for (let i = 1; i < 16; i++) w.spot(i);
    for (const a of w.balls) expect(w.free(a.x, a.y, a.id)).toBe(true);
  });
});
