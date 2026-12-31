/* How the computer lines up a shot: it looks, swings the cue round, corrects itself
 * a few times in smaller and smaller steps, settles, then draws back and shoots. */

/** Angles are relative to the final aim, times are seconds from the start. */
export interface Routine { from: number; turns: { at: number; time: number; to: number }[]; pull: number; shoot: number }

/** from: where the cue points now. glance: another ball to consider first. difficulty: 0 (tap-in) to 1. */
export function planAim(from: number, glance: number | null, difficulty: number, random = Math.random): Routine {
  const turns: Routine["turns"] = [], between = (a: number, b: number) => a + (b - a) * random();
  let t = between(0.5, 1.1), side = random() < 0.5 ? 1 : -1;
  const turn = (to: number, time: number, rest: number) => { turns.push({ at: t, time, to }); t += time + rest; };
  if (glance !== null) turn(glance, between(0.6, 0.9), between(0.4, 0.8));
  turn(side * between(0.03, 0.07), between(0.8, 1.2), between(0.2, 0.45));
  for (let i = 0, size = 0.022, n = 1 + Math.round(difficulty * 2 + random()); i < n; i++, size *= 0.45) {
    side = -side;
    turn(side * size * between(0.6, 1.2), between(0.35, 0.6), between(0.15, 0.45));
  }
  turn(0, between(0.4, 0.6), between(0.4, 0.8));
  return { from, turns, pull: t, shoot: t + between(0.8, 1.1) };
}

const ease = (k: number) => k * k * (3 - 2 * k);
export function aimOffset(r: Routine, t: number): number {
  let a = r.from;
  for (const m of r.turns) {
    if (t < m.at) break;
    a += (m.to - a) * ease(Math.min(1, (t - m.at) / m.time));
  }
  return a;
}
/** How far the cue is drawn back, 0 to 1, with a short stop before the stroke. */
export const drawBack = (r: Routine, t: number) => ease(Math.max(0, Math.min(1, (t - r.pull) / (r.shoot - r.pull - 0.15))));
