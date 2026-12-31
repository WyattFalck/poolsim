/* Computer player: list the pots geometry allows, play the best ones forward in
 * the real physics engine, and keep the one that leaves the best position. */

import { PHYS, POCKETS, World } from "./physics";
import { judge, legalTargets, type Call, type Hand, type State } from "./rules";

export type Level = "easy" | "medium" | "hard";
export interface Shot { angle: number; speed: number; side: number; top: number; x: number; y: number; pocket: number | null; ease?: number }
interface Line { id: number; pocket: number; d: number; ux: number; uy: number; gx: number; gy: number; entry: number }
interface PotOption { id: number; pocket: number; angle: number; speed: number; score: number }

/* error: aim error in radians (one sigma). sims: simulations allowed. make: if set, the chance of
 * potting is this times how easy the pot is, and a miss is a near miss instead of a random error.
 * Measured by playing each level against itself: easy 35%, medium 50%, hard 85%. */
const SKILL: Record<Level, { error: number; sims: number; make?: number }> = {
  easy: { error: 0.004, sims: 30, make: 0.5 },
  medium: { error: 0.0068, sims: 45 },
  hard: { error: 0.0006, sims: 200 }
};
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());

function pathClear(world: World, ax: number, ay: number, bx: number, by: number, ignore: number[]) {
  const dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy, gap = 2 * PHYS.R * 0.995;
  return world.balls.every(b => {
    if (!b.on || ignore.includes(b.id)) return true;
    const k = Math.max(0, Math.min(1, ((b.x - ax) * dx + (b.y - ay) * dy) / q));
    return Math.hypot(ax + dx * k - b.x, ay + dy * k - b.y) > gap;
  });
}

/* Object-ball lines to pockets, before asking whether the cue ball can get there. */
function openLines(world: World, targets: number[]): Line[] {
  const out: Line[] = [], { R, W, H } = PHYS;
  for (const id of targets) {
    const b = world.ball(id);
    for (const [pocket, p] of POCKETS.entries()) {
      const d = Math.hypot(p.ax - b.x, p.ay - b.y), ux = (p.ax - b.x) / d, uy = (p.ay - b.y) / d;
      const entry = ux * p.ux + uy * p.uy, gx = b.x - ux * 2 * R, gy = b.y - uy * 2 * R;
      if (entry < (p.side ? 0.6 : 0.3) || gx < R || gx > W - R || gy < R || gy > H - R) continue;
      if (pathClear(world, b.x, b.y, p.ax, p.ay, [0, id])) out.push({ id, pocket, d, ux, uy, gx, gy, entry });
    }
  }
  return out;
}

/* Lines that send a ball to a pocket off one cushion, found by reflecting the pocket in it. */
function bankLines(world: World, id: number): Line[] {
  const out: Line[] = [], { R, W, H } = PHYS, b = world.ball(id);
  for (const [pocket, p] of POCKETS.entries()) for (const side of [0, 1, 2, 3]) {
    const flat = side < 2, at = [R, H - R, R, W - R][side];                   // where the ball's centre turns
    if (Math.abs((flat ? p.ay : p.ax) - at) < 0.1) continue;
    const mx = flat ? p.ax : 2 * at - p.ax, my = flat ? 2 * at - p.ay : p.ay;
    const d = Math.hypot(mx - b.x, my - b.y), ux = (mx - b.x) / d, uy = (my - b.y) / d;
    const t = flat ? (at - b.y) / uy : (at - b.x) / ux, hx = b.x + ux * t, hy = b.y + uy * t;
    if (!(t > 0.03) || (flat ? hx < 0.12 || hx > W - 0.12 || Math.abs(hx - W / 2) < 0.1 : hy < 0.12 || hy > H - 0.12)) continue;
    const entry = (flat ? ux : -ux) * p.ux + (flat ? -uy : uy) * p.uy, gx = b.x - ux * 2 * R, gy = b.y - uy * 2 * R;
    if (entry < (p.side ? 0.7 : 0.35) || gx < R || gx > W - R || gy < R || gy > H - R) continue;
    if (pathClear(world, b.x, b.y, hx, hy, [0, id]) && pathClear(world, hx, hy, p.ax, p.ay, [0, id])) out.push({ id, pocket, d: d * 1.5, ux, uy, gx, gy, entry });
  }
  return out;
}

export function pots(world: World, targets: number[], cx: number, cy: number, lines = openLines(world, targets)): PotOption[] {
  const out: PotOption[] = [];
  for (const l of lines) {
    const dx = l.gx - cx, dy = l.gy - cy, c = Math.hypot(dx, dy);
    if (c < 1e-4) continue;
    const cut = (dx * l.ux + dy * l.uy) / c;
    if (cut < 0.2 || !pathClear(world, cx, cy, l.gx, l.gy, [0, l.id])) continue;
    out.push({
      id: l.id, pocket: l.pocket, angle: Math.atan2(dy, dx),
      speed: Math.sqrt(2 * PHYS.MU_ROLL * PHYS.G * (c + l.d / (cut * cut)) + 0.35) * 1.35,
      score: cut * l.entry / (0.35 + c * l.d + 0.3 * (c + l.d))
    });
  }
  return out.sort((a, b) => b.score - a.score);
}

/* A cushion changes the angle a little, so banks are searched over a wider fan. */
const BANK_NUDGES = [0, ...Array.from({ length: 10 }, (_, i) => (i + 1) * 0.004).flatMap(a => [a, -a])];

function nearestPocket(world: World, id: number): number {
  const b = world.ball(id), far = POCKETS.map(p => Math.hypot(p.x - b.x, p.y - b.y));
  return far.indexOf(Math.min(...far));
}

/* Generator: yields between simulations so the page stays responsive. */
export function* planShot(world: World, state: State, level: Level, hand: Hand, rules: { bankEight: boolean } | null = null): Generator<void, Shot, void> {
  const { W, H, R, V_MAX } = PHYS, skill = SKILL[level], cue = world.ball(0), me = state.turn;
  const before = world.balls.filter(b => b.on || b.id === 0).map(b => b.id), targets = legalTargets(state, before);
  const finish = (s: Partial<Shot> & Pick<Shot, "angle" | "speed">): Shot => ({ side: 0, top: 0, x: cue.x, y: cue.y, pocket: null, ...s, angle: s.angle + gauss() * skill.error, speed: Math.min(V_MAX, s.speed * (1 + gauss() * skill.error * 4)) });

  if (state.breaking && state.kind !== 'straight') {                 // straight pool opens with a careful shot instead
    const y = H / 2 + (Math.random() - 0.5) * 0.3, x = W / 4 - 0.03, apex = W * 0.75;
    return finish({ x, y, angle: Math.atan2(H / 2 - y, apex - x), speed: V_MAX * 0.97 });
  }

  let spots = [{ x: cue.x, y: cue.y }];
  const mustBank = (ids: number[]) => !!rules?.bankEight && ids.length === 1 && ids[0] === 8;
  const linesFor = (w: World, ids: number[]) => mustBank(ids) && w.ball(8).on ? bankLines(w, 8) : openLines(w, ids);
  const lines = linesFor(world, targets), bank = mustBank(targets), limit = bank ? 400 : skill.sims;
  if (hand) {
    const lim = hand === 'kitchen' ? W / 4 : W, tries: { x: number; y: number }[] = [];
    for (const l of lines) for (const turn of [0, 0.3, -0.3, 0.6, -0.6]) for (const d of [0.25, 0.5]) {
      const c = Math.cos(turn), s = Math.sin(turn);
      tries.push({ x: l.gx - d * (l.ux * c - l.uy * s), y: l.gy - d * (l.ux * s + l.uy * c) });
    }
    for (let i = 0; i < 40; i++) tries.push({ x: R + Math.random() * (lim - 2 * R), y: R + Math.random() * (H - 2 * R) });
    spots = tries.filter(p => p.x <= lim && world.free(p.x, p.y))
      .map(p => ({ ...p, q: pots(world, targets, p.x, p.y, lines)[0]?.score || 0 }))
      .sort((a, b) => b.q - a.q).slice(0, 4);
    if (!spots.length) spots = [{ x: cue.x, y: cue.y }];
  }
  yield;

  let best: (Shot & { v: number }) | null = null as (Shot & { v: number }) | null, sims = 0;
  const attempt = (s: Shot) => {
    const w = world.clone(), c = w.ball(0);
    c.x = s.x; c.y = s.y; c.on = true;
    w.strike(s.angle, s.speed, s.side, s.top); w.run(25); sims++;
    // Call the pocket the ball really goes to, which now and then is not the one aimed at.
    const drop = w.log.find(e => e.type === "pot" && targets.includes(e.a)), pocket = drop?.type === "pot" ? drop.pocket : s.pocket ?? nearestPocket(world, targets[0]);
    const call: Call | null = rules && { ...rules, pocket };
    const r = judge(state, w.log, before, call);
    let v: number;
    if (r.winner !== null) v = r.winner === me ? 1000 : -1000;
    else {
      const left = w.balls.filter(b => b.on).map(b => b.id), tg = legalTargets(r.state, left);
      const chance = c.on ? Math.min(2, pots(w, tg, c.x, c.y, linesFor(w, tg))[0]?.score || 0) : 2;
      // With no pot on, easy at least rolls one of its balls up to a pocket.
      const near = skill.make ? 30 * Math.max(0, 1 - 3 * Math.min(...targets.filter(i => w.ball(i).on && Math.hypot(w.ball(i).x - world.ball(i).x, w.ball(i).y - world.ball(i).y) > 0.02).flatMap(i => POCKETS.map(p => Math.hypot(p.x - w.ball(i).x, p.y - w.ball(i).y))))) : 0;
      v = r.foul ? -300 : r.state.turn === me ? 100 + 30 * chance : near - 20 * chance + 3 * Math.random();   // the random part stops endless safety play
    }
    if (!best || v > best.v) best = { ...s, pocket, v };
    return v;
  };

  const from = (lines: Line[]) => spots.flatMap(p => pots(world, targets, p.x, p.y, lines).slice(0, hand ? 2 : 6).map(o => ({ ...o, x: p.x, y: p.y })))
    .sort((a, b) => b.score - a.score);
  let options = from(lines), nudges = bank ? BANK_NUDGES : [0, 0.004, -0.004, 0.01, -0.01], most = limit;
  // No straight pot: like a person, easy looks for a bank.
  if (skill.make && !options.length) { options = from(targets.flatMap(id => bankLines(world, id))); nudges = BANK_NUDGES; most = 80; }
  for (const [top, k] of [[0, 1], [0.3, 1.5], [-0.35, 1.7], [0, 2.4]]) for (const o of options) {
    if (sims >= most) break;
    const speed = Math.min(V_MAX * 0.8, o.speed * k);
    // Small corrections cancel the throw the straight-line geometry ignores.
    for (const da of nudges) {
      const v = attempt({ x: o.x, y: o.y, angle: o.angle + da, speed, side: 0, top, pocket: o.pocket, ease: o.score });
      yield;
      if (v > 50) break;
    }
  }
  // Nothing drops: look for a legal hit that leaves little, including off cushions.
  if (!best || best.v < 50) {
    const p = spots[0];
    const far = (id: number) => Math.hypot(world.ball(id).x - p.x, world.ball(id).y - p.y);
    for (const id of [...targets].sort((a, b) => far(a) - far(b)).slice(0, 7)) {      // the nearest: a full rack is slow to play out
      const b = world.ball(id), a = Math.atan2(b.y - p.y, b.x - p.x);
      for (const off of [0, 0.02, -0.02]) { attempt({ ...p, angle: a + off, speed: 1.2 + Math.random() * 2, side: 0, top: 0, pocket: null }); yield; }
    }
    for (let i = 0; i < (targets.length > 7 ? 25 : 60) && best!.v < -100; i++) { attempt({ ...p, angle: Math.random() * 2 * Math.PI, speed: 2 + Math.random() * 3, side: 0, top: 0, pocket: null }); yield; }
  }
  if (!skill.make || best!.v < 50) return finish(best!);
  if (Math.random() < Math.min(0.95, skill.make * (best!.ease ?? 0.5))) return best!;

  // A near miss: turn the cue away from the pot in tiny steps until the ball just stays out.
  const side = Math.random() < 0.5 ? 1 : -1;
  let miss: Shot | null = null;
  for (const s of [side, -side]) for (let off = 0.0004; off < 0.08; off *= 1.25) {
    const shot = { ...best!, angle: best!.angle + s * off }, w = world.clone(), c = w.ball(0);
    c.x = shot.x; c.y = shot.y; c.on = true;
    w.strike(shot.angle, shot.speed, shot.side, shot.top); w.run(25);
    const r = judge(state, w.log, before, rules && { ...rules, pocket: shot.pocket });
    yield;
    if (r.made) continue;
    if (!r.foul && r.winner === null) return shot;
    miss ??= shot;
    break;                                         // this side gives away a foul: try the other
  }
  return miss ?? finish(best!);
}
