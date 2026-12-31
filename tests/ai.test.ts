import { expect, it } from "vitest";
import { planShot, type Level } from "../game/ai";
import { PHYS, World, rackFor } from "../game/physics";
import { judge, legalTargets, newState, tidy, type Hand, type Kind } from "../game/rules";

const { W, R } = PHYS;

/** The computer plays itself under the rules of its level. Returns how it ended, or null if nobody won. */
function playGame(level: Level, kind: Kind = "eight"): string | null {
  const rules = kind === "straight" ? { bankEight: false } : level === "easy" || kind === "nine" ? null : { bankEight: level === "hard" };
  let world = new World(rackFor(kind)), state = newState(0, kind), hand: Hand = "kitchen";
  for (let shot = 1; shot <= 400; shot++) {
    const cue = world.ball(0);
    if (!cue.on) {
      for (cue.x = W / 4, cue.y = R; !world.free(cue.x, cue.y); ) cue.y += 0.01;
      cue.on = true;
    }
    const plan = planShot(world, state, level, hand, rules);
    let step = plan.next();
    while (!step.done) step = plan.next();
    const p = step.value;
    if (hand) Object.assign(cue, { x: p.x, y: p.y });
    const before = world.balls.filter((b) => b.on).map((b) => b.id);
    world.strike(p.angle, p.speed, p.side, p.top);
    world.run();
    const result = judge(state, world.log, before, rules && { ...rules, pocket: p.pocket });
    if (result.winner !== null) return result.text;
    state = result.state; hand = tidy(world, result);
    if (result.rerack) { world = new World(rackFor(kind)); hand = "kitchen"; }
    const left = world.balls.filter((b) => b.on && b.id).map((b) => b.id), onEight = legalTargets(state, left).join() === "8";
    if (rules?.bankEight && onEight && world.inJaws(8)) world.spot(8);
  }
  return null;
}

it.each(["easy", "medium", "hard"] as const)("%s computer finishes 4 games against itself", (level) => {
  const ends = Array.from({ length: 4 }, () => playGame(level));
  expect(ends).not.toContain(null);
}, 30_000);

it.each(["easy", "medium", "hard"] as const)("%s computer finishes nine-ball and straight pool", (level) => {
  expect(["nine", "nine", "nine"].map(() => playGame(level, "nine"))).toEqual(Array(3).fill("Potted the 9 ball"));
  expect(playGame(level, "straight")).toMatch(/points to/);
}, 30_000);
