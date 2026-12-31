/*
 * The other people in the room, each with a mind of their own. A routine is a generator that runs a little every
 * frame: go for a drink, sit down with it, play darts, play pool, and so on, picked at random by what they feel like.
 * They find their way round the furniture, take turns, and the pool they play is real: same physics, rules and
 * planning as yours. Everything here is in the room of art/scene.glsl.
 */
import { planShot, type Level, type Shot } from "./ai";
import { PHYS, World, rackFor, type Ball } from "./physics";
import { BLACK, HAIR, JEANS, SKIN, TAN, WHITE, between, darts, shooting, sit, stand, stride, type Lamp, type Outfit, type Person, type Pose, type Vec, blinking, expression, feeling, gaze, react } from "./people";
import { judge, legalTargets, newState, tidy, type Hand, type Kind } from "./rules";
import { BOARD, LANES, ORDER_SEATS as BAR_SEATS, PUBS, PUB_SEATS, SIDE_TABLES, type Spot } from "./rooms";
import type { TableStyle } from "./tables";

const { W, H, R, DT } = PHYS;
export const MID = { x: W / 2, y: H / 2 };
export type Task = Generator<void, void, void>;
const between2 = (a: number, b: number) => a + (b - a) * Math.random();
const pick = <T>(of: readonly T[]): T => of[Math.floor(Math.random() * of.length)];
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (k: number) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
const toward = (a: Spot, b: Spot) => Math.atan2(b.y - a.y, b.x - a.x), gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);

/* The furniture ------------------------------------------------------ */
const ORDER: Spot[] = [{ x: -1.70, y: -2.45 }, { x: -1.70, y: 3.45 }], RACKS: Spot[] = [{ x: 3.05, y: -4.12 }, { x: -0.75, y: 4.98 }], JUKEBOX: Spot = { x: 3.55, y: 4.42 };
/* Finding the way ---------------------------------------------------- */
const CELL = 0.15, X0 = -1.95, Y0 = -4.35, NX = 52, NY = 65;
const inside = (p: Spot, x: number, y: number, hx: number, hy: number) => Math.abs(p.x - x) < hx && Math.abs(p.y - y) < hy;
/** Is there something in the way here? The space round the player's own table is kept clear for the two who play there. */
export function blocked(p: Spot): boolean {
  return p.x < X0 || p.x > 5.7 || p.y < Y0 || p.y > 5.15 || inside(p, MID.x, MID.y, 1.95, 1.40) || SIDE_TABLES.some((y) => inside(p, MID.x, y + H / 2, 1.40, 0.84))
    || PUBS.some((q) => gap(p, q) < 0.52) || [...PUB_SEATS, ...BAR_SEATS].some((q) => gap(p, q) < 0.30) || inside(p, 3.55, 5.1, 0.55, 0.45);
}
const inTable = (p: Spot) => [0, ...SIDE_TABLES].some((y) => inside(p, MID.x, y + H / 2, 1.27, 0.71));
const cell = (i: number): Spot => ({ x: X0 + (i % NX + 0.5) * CELL, y: Y0 + (Math.floor(i / NX) + 0.5) * CELL });
let walls: Uint8Array | null = null;
const map = () => walls ??= Uint8Array.from({ length: NX * NY }, (_, i) => Number(blocked(cell(i))));
function clear(a: Spot, b: Spot): boolean {
  const n = Math.ceil(gap(a, b) / 0.08);
  for (let i = 0; i <= n; i++) if (blocked({ x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n })) return false;
  return true;
}
/** A way from a to b round the furniture, as corners to walk to. The ends may themselves be up against something. */
export function route(a: Spot, b: Spot): Spot[] {
  const m = map(), near = (p: Spot) => { let best = 0, far = Infinity; for (let i = 0; i < m.length; i++) if (!m[i]) { const d = gap(cell(i), p); if (d < far) { far = d; best = i; } } return best; };
  if (clear(a, b)) return [b];
  const from = near(a), to = near(b), cost = new Float32Array(m.length).fill(Infinity), came = new Int32Array(m.length).fill(-1), open = new Set([from]); cost[from] = 0;
  const goal = cell(to);
  while (open.size) {
    let at = -1, least = Infinity; for (const i of open) { const c = cost[i] + gap(cell(i), goal) / CELL; if (c < least) { least = c; at = i; } }
    if (at === to) break;
    open.delete(at); const x = at % NX, y = Math.floor(at / NX);
    for (let dx = -1; dx < 2; dx++) for (let dy = -1; dy < 2; dy++) {
      const u = x + dx, v = y + dy, i = v * NX + u; if ((!dx && !dy) || u < 0 || v < 0 || u >= NX || v >= NY || m[i] || (dx && dy && (m[y * NX + u] || m[v * NX + x]))) continue;
      const c = cost[at] + (dx && dy ? 1.414 : 1); if (c < cost[i] - 1e-4) { cost[i] = c; came[i] = at; open.add(i); }
    }
  }
  const all: Spot[] = [b]; for (let i = to; i >= 0; i = came[i]) all.unshift(cell(i));
  const out: Spot[] = []; let at = a;                                   // cut the corners that can be cut
  for (let i = 0; i < all.length; ) { let j = i; for (let k = all.length - 1; k > i; k--) if (clear(at, all[k])) { j = k; break; } out.push(all[j]); at = all[j]; i = j + 1; }
  return out;
}

/** The same where only the player's own table is in the way. */
export function around(a: Spot, b: Spot): Spot[] {
  const free = (p: Spot, q: Spot) => { for (let i = 0; i <= 40; i++) if (inside({ x: p.x + (q.x - p.x) * i / 40, y: p.y + (q.y - p.y) * i / 40 }, MID.x, MID.y, 1.75, 1.2)) return false; return true; };
  if (free(a, b)) return [b]; const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => ({ x: MID.x + 2.0 * x, y: MID.y + 1.45 * y }));
  const ways = c.flatMap((p, i) => [[p, b], [p, c[(i + 1) % 4], b], [p, c[(i + 3) % 4], b], [p, c[(i + 1) % 4], c[(i + 2) % 4], b]]).filter((w) => [a, ...w].every((p, i, all) => !i || free(all[i - 1], p)));
  const long = (w: Spot[]) => [a, ...w].reduce((s, p, i, all) => s + (i ? gap(all[i - 1], p) : 0), 0); return ways.sort((p, q) => long(p) - long(q))[0] ?? [b];
}

/* A game of pool at another table ------------------------------------ */
export class Game {
  world = new World(); state = newState(); players: Npc[] = []; games = 0;
  phase: "wait" | "plan" | "walk" | "aim" | "run" = "wait"; shot: Shot | null = null; since = 0;
  private hand: Hand = "kitchen"; private thinker: ReturnType<typeof planShot> | null = null; private before: number[] = []; private acc = 0;
  constructor(readonly y: number, readonly kind: Kind, private level: Level) { this.rack(0); }
  /** Whoever is walking to or down on a shot: it stays theirs if someone joins or leaves meanwhile. */
  playing: Npc | null = null;
  get mid(): Vec { return [MID.x, this.y + H / 2, 0]; }
  get shooter(): Npc | undefined { return this.players[this.state.turn % Math.max(1, this.players.length)]; }
  get cue(): Ball { return this.world.ball(0); }
  rack(turn: number) { this.world = new World(rackFor(this.kind)); this.world.spinVisuals = true; this.state = newState(turn, this.kind); this.hand = "kitchen"; this.phase = "wait"; }

  update(dt: number) {
    this.since += dt;
    if (this.phase === "run") {
      this.acc = Math.min(this.acc + dt, 0.2);
      while (this.acc >= DT && this.world.moving) { this.world.step(); this.acc -= DT; }
      if (!this.world.moving) this.settle();
    } else if (this.phase === "wait" && this.shooter && this.since > 0.8) {
      if (this.hand) this.place();
      this.thinker = planShot(this.world, this.state, this.level, this.hand, null); this.phase = "plan"; this.shot = null;
    } else if (this.phase === "plan") {
      const end = performance.now() + 0.6;                              // a sliver of each frame, so your game never stutters
      do { const r = this.thinker!.next(); if (r.done) { this.shot = r.value; if (this.hand) Object.assign(this.cue, { x: r.value.x, y: r.value.y }); this.phase = "walk"; break; } } while (performance.now() < end);
    }
  }
  private place() {
    const c = this.cue; Object.assign(c, { on: true, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, z: 0, vz: 0 });
    for (let i = 0; i < 400; i++) { const x = i ? between2(R, W / 4) : W / 4, y = i ? between2(R, H - R) : H / 2; if (this.world.free(x, y)) { Object.assign(c, { x, y }); return; } }
  }
  strike() {
    const s = this.shot!; this.before = this.world.balls.filter((b) => b.on).map((b) => b.id);
    this.world.strike(s.angle, s.speed, s.side, s.top); this.phase = "run"; this.playing = null; this.since = 0; this.acc = 0;
  }
  private settle() {
    const r = judge(this.state, this.world.log, this.before, null), turn = this.state.turn; this.since = 0;
    this.players.forEach((n, i) => { n.mood = feeling(i === turn % this.players.length, r, r.winner === null ? null : i === r.winner % this.players.length); n.moodAt = n.room.time; });
    if (r.winner !== null && r.winner !== undefined) { this.games++; this.rack(r.winner); return; }
    this.hand = tidy(this.world, r); this.state = r.state; this.phase = "wait";
    if (r.rerack) this.rack(r.state.turn);
  }
  leave(who: Npc) { this.players = this.players.filter((p) => p !== who); if (this.phase !== "run" && !this.playing) { this.phase = "wait"; this.since = 0; } }
}

/* Someone ------------------------------------------------------------ */
type Want = "darts" | "drink" | "bar" | "pub" | "pool" | "music" | "talk";
export class Npc {
  mood = 0; moodAt = -9; dir = 0; doing = "idle"; dart: Vec | null = null; glass = 0; pose: Pose; history: string[] = [];
  private task: Task; private from: Pose | null = null; private key = ""; private mixed = 1; private took = 0.5; private step = 0; private pace = 0; private lights: Lamp[] = [];
  constructor(readonly room: Room, public x: number, public y: number, readonly outfit: Outfit, readonly seed: number, life?: (n: Npc) => Task) {
    this.dir = toward(this, MID); this.pose = stand(x, y, this.dir, 0, seed); this.task = life ? life(this) : this.live();
  }
  update() {
    this.dart = null; this.task.next();
    this.mixed = Math.min(1, this.mixed + this.room.dt / this.took);
  }
  /** Take up a pose. A new key means a new thing to do, and the body moves into it over `took` seconds. */
  be(key: string, pose: Pose, took = 0.5) {
    if (key !== this.key) { this.from = this.room.hurry ? null : this.pose; this.key = key; this.mixed = 0; this.took = took; }
    this.pose = this.from && this.mixed < 1 ? between(this.from, pose, Math.max(1e-6, ease(this.mixed))) : pose;       // what they hold changes at once
  }
  person(): Person {
    const ago = this.room.time - this.moodAt, p = react(this.pose, this.mood, ago), all = this.room.lamps.map((l) => ({ l, w: l[3] / (0.3 + (l[0] - p.x) ** 2 + (l[1] - p.y) ** 2) })).sort((a, b) => b.w - a.w);
    [0, 1].forEach((i) => { const to = all[Math.min(i, all.length - 1)].l, k = this.lights[i] ?? to; this.lights[i] = this.room.hurry ? to : k.map((v, j) => v + (to[j] - v) * 0.08) as Lamp; });
    return { pose: p, outfit: this.outfit, light: this.lights[0], light2: this.lights[1], seed: this.seed, blink: blinking(this.room.time, this.seed), face: expression(p, this.room.time, this.seed, this.mood, ago) };
  }
  private get holding() { return this.glass > 0 ? "glass" as const : "none" as const; }

  /** Walk there; the hands carry whatever `hold` says. */
  *walk(to: Spot, hold: Pose["hold"] = this.holding, speed = 1.15, until?: () => boolean): Task {
    if (this.room.hurry) { this.x = to.x; this.y = to.y; return; }
    const path = this.room.place === "blue" ? route(this, to) : around(this, to);
    for (let i = 0; i < path.length && !until?.(); ) {
      const dt = this.room.dt, goal = path[i], far = gap(this, goal), last = i === path.length - 1;
      if (far < (last ? 0.03 : 0.12)) { i++; continue; }
      let way = toward(this, goal), slow = 1;
      for (const o of this.room.all) if (o !== this) {                   // step round people, and let them by
        const d = gap(this, o), side = wrap(toward(this, o) - way); if (d < 0.75 && Math.abs(side) < 1.1) { way += (side > 0 ? -1 : 1) * 0.9 * (1 - d / 0.75); slow = Math.min(slow, Math.max(0.35, d / 0.75)); }
      }
      const want = speed * slow * (last ? Math.min(1, far / 0.35 + 0.15) : 1);
      this.pace += (want - this.pace) * (1 - Math.exp(-dt * 6)); const go = Math.min(far, this.pace * dt);
      const next = { x: this.x + Math.cos(way) * go, y: this.y + Math.sin(way) * go };
      if (inTable(next) && !inTable(this)) { if (!inTable({ x: next.x, y: this.y })) this.x = next.x; else if (!inTable({ x: this.x, y: next.y })) this.y = next.y; }      // along the edge
      else if (this.room.place === "blue" && far > 0.5 && blocked(next) && !blocked(this)) { this.x += (goal.x - this.x) / far * go; this.y += (goal.y - this.y) / far * go; } else Object.assign(this, next);
      this.turn(way, 7); this.step += go * 4.2;
      const p = stand(this.x, this.y, this.dir, this.room.time, this.seed, { hold }); stride(p, this.step, Math.min(1, this.pace / 0.8)); this.be("walk", p, 0.3);
      yield;
    }
    this.pace = 0;
  }
  turn(to: number, rate: number) { this.dir += wrap(to - this.dir) * (this.room.hurry ? 1 : 1 - Math.exp(-this.room.dt * rate)); }
  /** Stand about for a while, facing something. */
  *linger(seconds: number, face: Spot | (() => Spot), e: { talk?: boolean; hold?: Pose["hold"]; key?: string; until?: () => boolean } = {}): Task {
    for (const end = this.room.time + seconds; this.room.time < end && !e.until?.(); ) {
      this.turn(toward(this, typeof face === "function" ? face() : face), 5);
      this.be(e.key ?? "stand", stand(this.x, this.y, this.dir, this.room.time, this.seed, { hold: e.hold ?? this.holding, talk: e.talk }));
      yield;
    }
  }

  /** What to do next: whatever they feel most like, but seldom the same thing again. */
  private choose(): Want {
    const r = this.room, w: Record<Want, number> = {
      darts: r.lanes.some((l) => l.length < 2) ? 1.1 : 0, drink: this.glass ? 0 : 1.0, bar: this.glass ? 1.1 : 0, pub: this.glass ? 1.1 : 0,
      pool: r.games.some((g) => g.players.length < 2) ? (r.games.some((g) => g.players.length === 1) ? 2.2 : 1.4) : 0, music: r.taken.has("music") ? 0 : 0.3, talk: 0.6,
    };
    for (const [i, h] of this.history.slice(-2).reverse().entries()) if (h in w) w[h as Want] *= i ? 0.35 : 0.04;
    return (Object.keys(w) as Want[]).map((k) => ({ k, v: w[k] * between2(0.3, 1) })).sort((a, b) => b.v - a.v)[0].k;
  }
  private *live(): Task {
    for (;;) {
      const what = this.choose(); this.doing = what; this.history.push(what); if (this.history.length > 12) this.history.shift();
      yield* { darts: () => this.playDarts(), drink: () => this.order(), bar: () => this.sitDown(BAR_SEATS, "bar"), pub: () => this.sitDown(PUB_SEATS, "pub"), pool: () => this.playPool(), music: () => this.music(), talk: () => this.chat() }[what]();
      yield;
    }
  }
  private *order(): Task {
    const free = ORDER.filter((_, i) => !this.room.taken.has("order" + i)); if (!free.length) return yield* this.chat();
    const spot = pick(free), name = "order" + ORDER.indexOf(spot); this.room.taken.set(name, this);
    yield* this.walk(spot); this.room.orders.push({ who: this, y: spot.y }); const served = () => this.glass > 0;
    yield* this.linger(25, { x: -3, y: spot.y }, { talk: true, key: "order", until: served }); this.glass = Math.round(between2(1, 3));
    this.room.orders = this.room.orders.filter((o) => o.who !== this); yield* this.linger(between2(1, 3), { x: -3, y: spot.y }); this.room.taken.delete(name);
  }
  private *sitDown(seats: Spot[], name: string): Task {
    const free = seats.filter((_, i) => !this.room.taken.has(name + i)); if (!free.length) return;
    const seat = pick(free), id = name + seats.indexOf(seat), table = name === "pub" ? PUBS[(seat as { pub?: number }).pub!] : { x: -2.35, y: seat.y };
    this.room.taken.set(id, this); const out = toward(table, seat), beside = { x: seat.x + Math.cos(out) * 0.36, y: seat.y + Math.sin(out) * 0.36 };
    yield* this.walk(beside); const face = toward(seat, table);
    while (!this.room.hurry && Math.abs(wrap(face - this.dir)) > 0.12) { this.turn(face, 6); this.be("stand", stand(this.x, this.y, this.dir, this.room.time, this.seed, { hold: "glass" })); yield; }
    this.x = seat.x; this.y = seat.y; this.dir = face;
    for (const end = this.room.time + between2(18, 45); this.room.time < end; ) { this.be("sit", sit(seat.x, seat.y, face, this.room.time, this.seed, name === "pub" ? 1.088 : 1.115), 1.1); yield; }
    this.x = beside.x; this.y = beside.y; this.glass--; yield* this.linger(1.2, table, { key: "rise" }); this.room.taken.delete(id);
  }
  private *music(): Task {
    this.room.taken.set("music", this); yield* this.walk(JUKEBOX);
    for (const end = this.room.time + between2(5, 9); this.room.time < end; ) {
      this.turn(Math.PI / 2, 6); const p = stand(this.x, this.y, this.dir, this.room.time, this.seed, { hold: "none" }), t = this.room.time * 1.3 + this.seed;
      p.hands[1] = [this.x + 0.08 * Math.sin(t), this.y + 0.36 + 0.05 * Math.max(0, Math.sin(t * 2.3)), 0.24 + 0.05 * Math.cos(t * 1.4)]; p.look = [0, 1, -0.45]; p.bend = 0.12; this.be("music", p); yield;
    }
    this.room.taken.delete("music");
  }
  /** Go over to someone who is standing or sitting still, or look at the pictures. */
  private *chat(): Task {
    const spots: Spot[] = [{ x: 0.5, y: -4.15 }, { x: 1.7, y: 5.0 }, { x: 5.4, y: 3.9 }, { x: 5.3, y: 0.6 }, { x: 3.55, y: -3.1 }, { x: -1.35, y: 4.4 }];
    const friend = this.room.npcs.find((n) => n !== this && ["bar", "pub", "talk"].includes(n.doing) && !this.room.taken.has("by" + n.seed) && Math.random() < 0.6);
    if (friend) {
      const near = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => ({ x: friend.x + 0.85 * Math.cos(k * 0.785), y: friend.y + 0.85 * Math.sin(k * 0.785) })).filter((p) => !blocked(p) && this.room.npcs.every((n) => n === this || gap(n, p) > 0.6)).sort((a, b) => gap(a, this) - gap(b, this))[0];
      if (near) { const id = "by" + friend.seed; this.room.taken.set(id, this); yield* this.walk(near); yield* this.linger(between2(9, 20), friend, { talk: true, key: "talk", until: () => gap(friend, near) > 1.4 }); this.room.taken.delete(id); return; }
    }
    const s = pick(spots.filter((p) => this.room.npcs.every((n) => n === this || gap(n, p) > 0.7))) ?? spots[0]; yield* this.walk(s);
    yield* this.linger(between2(6, 12), { x: s.x * 1.6 - MID.x * 0.6, y: s.y * 1.6 - MID.y * 0.6 });
  }

  private *playDarts(): Task {
    const n = this.room.lanes.findIndex((l) => l.length < 2); if (n < 0) return;
    const lane = this.room.lanes[n], y = LANES[n], stuck = this.room.stuck[n], board: Vec = [BOARD, y, 0.93], line = { x: 3.55, y: y - 0.07 }; this.glass = 0; lane.push(this);
    const rounds = Math.round(between2(2, 4)); let played = 0;
    while (played < rounds) {
      const aside = { x: 3.62, y: y + (n ? 0.72 : -0.78) };
      if (lane[0] !== this) { if (gap(this, aside) > 0.1) yield* this.walk(aside); else yield* this.linger(0.4, { x: 4.6, y }, { key: "watch" }); continue; }
      yield* this.walk(line); while (!this.room.hurry && Math.abs(wrap(this.dir)) > 0.05) { this.turn(0, 7); this.be("stand", stand(this.x, this.y, this.dir, this.room.time, this.seed)); yield; }
      const aims: [number, number][] = [];
      for (let tries = 0; aims.length < 3; tries++) { const a = Math.random() * 7, r = 0.19 * Math.sqrt(Math.random()), at: [number, number] = [r * Math.cos(a), r * Math.sin(a)]; if (tries > 50 || aims.every((q) => Math.hypot(q[0] - at[0], q[1] - at[1]) > 0.035)) aims.push(at); }
      const spot = (i: number): Vec => [BOARD, y + aims[i][0], 0.93 + aims[i][1]];
      for (const t0 = this.room.time; this.room.time - t0 < 6.1; ) { const d = darts(this.x, this.y, 0, this.room.time - t0, board, aims); while (stuck.length < d.landed) stuck.push(spot(stuck.length)); this.be("darts", d.pose, 0.4); this.dart = this.room.hurry ? null : d.dart; yield; }
      yield* this.walk({ x: 5.42, y });                                    // fetch them
      for (const start = this.room.time; this.room.time < start + 2.1; ) {  // one at a time, the last thrown first
        const k = (this.room.time - start) / 0.7, i = Math.max(0, 2 - Math.floor(k)); if (k % 1 > 0.6) stuck.length = Math.min(stuck.length, i); this.turn(0, 7); const p = stand(this.x, this.y, this.dir, this.room.time, this.seed); { const q = spot(i); p.hands[1] = [q[0] - 0.13 - 0.10 * Math.max(0, k % 1 - 0.6) / 0.4, q[1], q[2]]; } this.be("fetch", p); yield;
      }
      stuck.length = 0;
      played++; lane.push(lane.shift()!); if (lane.length < 2) yield* this.walk(aside);
    }
    lane.splice(lane.indexOf(this), 1);
  }

  private *playPool(): Task {
    const open = this.room.games.filter((g) => g.players.length < 2).sort((a, b) => b.players.length - a.players.length); if (!open.length) return;
    const g = open[0], rack = RACKS[this.room.games.indexOf(g)]; this.glass = 0; g.players.push(this);
    yield* this.walk(rack); yield* this.linger(0.9, { x: rack.x, y: rack.y < 0 ? -9 : 9 }, { key: "rack" });       // take a cue
    const stay = g.games + Math.round(between2(1, 2)), late = this.room.time + 420;
    while (g.games < stay && this.room.time < late && !(g.players.length === 1 && this.room.time > late - 260)) {
      if (g.shooter === this && g.phase === "walk" && !g.playing) yield* this.shoot(g);
      else {
        const spots = [-1.75, 1.75].flatMap((x) => [{ x: MID.x + x, y: g.mid[1] + (g.y < 0 ? 0.75 : -0.75) }, { x: MID.x + x, y: g.mid[1] }]), other = g.players.find((p) => p !== this);
        const away = spots.filter((s) => !blocked(s)).sort((a, b) => (other ? gap(b, other) - gap(a, other) : 0) + 0.4 * (gap(a, this) - gap(b, this)))[0];
        if (g.shooter !== this && other && gap(this, other) < 1.0 && gap(this, away) > 0.3) yield* this.walk(away, "cue");
        const c = () => ({ x: g.cue.x, y: g.cue.y + g.y }); yield* this.linger(0.3, c, { hold: "cue", key: "wait" });
      }
    }
    g.leave(this); yield* this.walk(rack, "cue"); yield* this.linger(0.8, { x: rack.x, y: rack.y < 0 ? -9 : 9 }, { hold: "cue", key: "rack" });
  }
  /** Walk to the shot, get down, feather the cue a few times, and play it. */
  private *shoot(g: Game): Task {
    g.playing = this; const s = g.shot!, ball: Vec = [g.cue.x, g.cue.y + g.y, 0], up = 0.075;
    const lie = (drawn: number) => { const b: Vec = [-Math.cos(s.angle), -Math.sin(s.angle), up], tip: Vec = [ball[0] + b[0] * (0.036 + drawn), ball[1] + b[1] * (0.036 + drawn), R + up * drawn]; return shooting(ball, s.angle, tip, [tip[0] + b[0] * PHYS.CUE, tip[1] + b[1] * PHYS.CUE, tip[2] + b[2] * PHYS.CUE], g.mid); };
    const mark = g.world.aimedAt(s.angle, legalTargets(g.state, g.world.balls.filter((b) => b.on).map((b) => b.id))), eye = (p: Pose) => (mark ? gaze(p, [mark.x, mark.y + g.y, R]) : p);
    const over = lie(0), spot = { x: over.x, y: over.y };
    while (Math.abs(spot.x - g.mid[0]) < 1.26 + 0.38 && Math.abs(spot.y - g.mid[1]) < 0.70 + 0.38) { spot.x -= Math.cos(s.angle) * 0.02; spot.y -= Math.sin(s.angle) * 0.02; }      // stands far enough from the rail for the cue to be upright
    yield* this.walk(spot, "cue", 1.25);
    while (!this.room.hurry && Math.abs(wrap(s.angle - this.dir)) > 0.06) { this.turn(s.angle, 7); this.be("wait", eye(stand(this.x, this.y, this.dir, this.room.time, this.seed, { hold: "cue" }))); yield; }
    g.phase = "aim"; const aim = between2(2.9, 4.9), t0 = this.room.time, power = 0.07 + 0.16 * Math.min(1, s.speed / 6);
    for (let hit = false; ; ) {
      const t = this.room.time - t0; let drawn = 0.045 * (1 - Math.cos(Math.max(0, t - 1.2) * 4.2)) / 2 * Number(t < aim - 0.7);
      if (t >= aim - 0.7) drawn = power * ease((t - aim + 0.7) / 0.55);
      if (t >= aim) drawn = Math.max(-0.10, power - (t - aim) * Math.max(2.5, s.speed));
      if (!hit && (drawn <= 0 && t > aim)) { hit = true; g.strike(); }
      this.be("shoot", eye(lie(drawn)), 1.2); if (t > aim + 0.9) break;
      yield;
    }
    while ((g.phase as string) === "run" && !this.room.hurry) yield* this.linger(0.2, () => ({ x: g.cue.x, y: g.cue.y + g.y }), { hold: "cue", key: "wait" });
  }
}

/* The room ----------------------------------------------------------- */
const wear = (top: Outfit["top"], shirt: Vec, inner: Vec, legs: Vec, skin: number, hair: number, style: Outfit["style"], more: Partial<Outfit> = {}): Outfit => ({ top, shirt, inner, legs, skin: SKIN[skin], hair: HAIR[hair], style, ...more });
const REGULARS: Outfit[] = [
  wear("tee", [0.022, 0.085, 0.14], BLACK, JEANS, 1, 0, "cropped", { beard: 0.8, girth: 1.05, body: "denim" }),
  wear("jacket", [0.10, 0.052, 0.022], [0.42, 0.40, 0.36], JEANS, 0, 1, "short", { beard: 0.3, body: "gilet" }),
  wear("shirt", [0.30, 0.055, 0.050], BLACK, BLACK, 3, 2, "long", { fem: true, tall: 0.94, girth: 0.93, body: "tee" }),
  wear("tee", [0.045, 0.048, 0.052], BLACK, TAN, 2, 0, "cropped", { beard: 0.5, tall: 1.03, girth: 1.1, body: "hoodie" }),
  wear("jacket", [0.018, 0.022, 0.032], [0.30, 0.05, 0.05], BLACK, 4, 0, "curly", { fem: true, tall: 0.95, body: "suit" }),
  wear("shirt", [0.11, 0.15, 0.20], WHITE, TAN, 0, 3, "short", { glasses: true, girth: 1.18, tall: 0.98, body: "gilet", tint: [0.55,0.72,0.95] }),
  wear("tee", [0.38, 0.35, 0.29], BLACK, JEANS, 1, 0, "short", { tall: 1.01, girth: 0.96, body: "denim", tint: [1,0.72,0.5] }),
  wear("shirt", [0.034, 0.075, 0.045], BLACK, JEANS, 3, 4, "short", { beard: 0.95, girth: 1.12, body: "hoodie", tint: [1.6,0.75,0.6] }),
  wear("tee", [0.12, 0.030, 0.085], BLACK, BLACK, 0, 1, "bun", { fem: true, tall: 0.93, girth: 0.92, body: "cardigan" }),
  wear("jacket", [0.034, 0.050, 0.085], [0.10, 0.10, 0.11], JEANS, 2, 0, "bald", { beard: 0.6, girth: 1.08, body: "denim", tint: [0.42,0.45,0.5] }),
  wear("shirt", WHITE, BLACK, JEANS, 4, 0, "long", { fem: true, tall: 0.96, glasses: true, body: "cardigan", tint: [0.75,1.2,1.5] }),
];
export class Room {
  npcs: Npc[] = []; games: Game[] = []; time = Math.random() * 100; dt = 0;
  /** True while catching up with the evening so far: walks take no time. */
  hurry = false;
  lanes: Npc[][] = [[], []]; stuck: Vec[][] = [[], []]; taken = new Map<string, Npc>(); orders: { who: Npc; y: number }[] = []; lamps: Lamp[] = [];
  constructor(readonly place: TableStyle) {
    if (place === "green") this.arena(); else if (place === "ice") this.lake(); else this.bar();
    this.hurry = true; for (let i = 0; i < 260; i++) this.update(0.1); this.hurry = false; for (let i = 0; i < 12; i++) this.update(0.1);
  }
  update(dt: number) {
    this.dt = dt; this.time += dt;
    for (const g of this.games) g.update(dt);
    for (const n of this.npcs) n.update();
  }
  /** Every dart in the air or in a board, by its point. */
  darts(): Vec[] { return [...this.stuck.flat(), ...this.npcs.flatMap((n) => (n.dart ? [n.dart] : []))]; }
  /** The opponent, when away from the table. */
  guest: Npc | null = null;
  get all(): Npc[] { return this.guest ? [...this.npcs, this.guest] : this.npcs; }
  people(): Person[] { return this.npcs.map((n) => n.person()); }

  private bar() {
    this.lamps = [[MID.x, MID.y, 1.15, 1.0], ...SIDE_TABLES.map((y): Lamp => [MID.x, y + H / 2, 1.0, 1.25]), ...PUBS.map((p): Lamp => [p.x, p.y, 1.12, 0.75]), ...[0, 1, 2, 3].map((i): Lamp => [-2.35, -1.9 + 1.25 * i, 1.18, 0.75]), ...LANES.map((y): Lamp => [5.2, y, 1.7, 0.95]), [3.5, 4.6, 0.3, 0.3]];
    this.games = [new Game(SIDE_TABLES[0], "nine", "medium"), new Game(SIDE_TABLES[1], "eight", "medium")];
    REGULARS.forEach((o, i) => this.npcs.push(new Npc(this, 3.5, -3 + i * 0.1, o, i + 1)));
    const room = this;
    this.npcs.push(new Npc(this, -2.92, 0.5, wear("vest", WHITE, BLACK, BLACK, 0, 0, "short", { beard: 0.6, body: "vest" }), 40, function* (n): Task {       // behind the bar
      n.doing = "serving";
      for (let y = 0.5; ; ) {
        const o = room.orders[0]; if (o) y = Math.max(-2.7, Math.min(3.5, o.y)); else if (Math.random() < room.dt / 9) y = between2(-1.8, 2.8);
        const far = y - n.y;
        if (Math.abs(far) > 0.05 && !room.hurry) {
          const go = Math.sign(far) * Math.min(Math.abs(far), 1.0 * room.dt), d = Math.sign(far) * Math.PI / 2; n.y += go; n.dir += wrap(d - n.dir) * (1 - Math.exp(-room.dt * 7)); n["step"] += Math.abs(go) * 4.2;
          const p = stand(n.x, n.y, n.dir, room.time, n.seed); stride(p, n["step"], 1); n.be("walk", p, 0.3); yield; continue;
        }
        n.y = y;
        for (const end = room.time + (o ? 2.8 : 1.5); room.time < end; ) {                       // pour, or wipe the counter
          n.dir += wrap(0 - n.dir) * (1 - Math.exp(-room.dt * 7)); const p = stand(n.x, n.y, n.dir, room.time, n.seed, { hold: o ? "glass" : "none" }), t = room.time;
          p.hands[1] = o ? [n.x + 0.34, n.y + 0.08, 0.42 + 0.04 * Math.sin(t * 2)] : [n.x + 0.40 + 0.05 * Math.sin(t * 5), n.y + 0.14 + 0.12 * Math.cos(t * 5), 0.36]; p.hands[0] = [n.x + 0.36, n.y - 0.16, o ? 0.52 : 0.36]; p.bend = 0.14; p.look = [1, 0.1, -0.35];
          n.be(o ? "pour" : "wipe", p); yield;
        }
        if (o) { o.who.glass = 2; room.orders = room.orders.filter((q) => q !== o); }
      }
    }));
  }
  /** Someone who moves between a few places and looks on. They go by way of the first, so it must lie clear of the table from the others. */
  private wander(at: Spot[], outfit: Outfit, seed: number, face: Spot, behind: boolean) {
    const room = this;
    this.npcs.push(new Npc(this, at[0].x, at[0].y, outfit, seed, function* (n): Task {
      n.doing = "watching";
      for (let i = 0, was = 0; ; was = i, i = (i + 1 + Math.floor(Math.random() * (at.length - 1))) % at.length) {
        if (!room.hurry) for (const to of was && i ? [at[0], at[i]] : [at[i]]) for (let far; (far = gap(n, to)) > 0.03; ) {
          const way = toward(n, to), go = Math.min(far, 0.9 * room.dt); n.x += Math.cos(way) * go; n.y += Math.sin(way) * go; n.dir += wrap(way - n.dir) * (1 - Math.exp(-room.dt * 6)); n["step"] += go * 4.2;
          const p = stand(n.x, n.y, n.dir, room.time, seed); stride(p, n["step"], Math.min(1, far / 0.3)); n.be("walk", p, 0.3); yield;
        }
        for (const end = room.time + between2(8, 22); room.time < end; ) { n.dir += wrap(toward(n, face) - n.dir) * (1 - Math.exp(-room.dt * 5)); n.be("look", stand(n.x, n.y, n.dir, room.time, seed, { behind }), 0.6); yield; }
      }
    }));
  }
  private arena() {
    this.lamps = [[MID.x, MID.y, 1.5, 2.2], [MID.x, MID.y - 4, 4, 4]];
    this.wander([{ x: -1.55, y: 2.55 }, { x: -1.7, y: -1.45 }, { x: 0.4, y: 2.85 }], wear("vest", WHITE, BLACK, BLACK, 3, 3, "short", { body: "suit" }), 1, MID, true);                 // the referee
    this.wander([{ x: 4.2, y: -1.55 }, { x: 4.35, y: 0.3 }, { x: 2.6, y: -1.95 }], wear("jacket", [0.022, 0.024, 0.032], BLACK, BLACK, 2, 0, "cropped", { beard: 0.5, body: "denim", tint: [0.4, 0.42, 0.5] }), 6, MID, false);
    this.wander([{ x: 4.35, y: 2.9 }, { x: 2.9, y: 3.05 }], wear("jacket", [0.05, 0.055, 0.08], WHITE, BLACK, 1, 1, "bun", { fem: true, tall: 0.96, body: "cardigan" }), 9, MID, true);
  }
  private lake() {
    const room = this, coats: Vec[] = [[0.42, 0.03, 0.03], [0.03, 0.12, 0.40], [0.45, 0.26, 0.03], [0.05, 0.22, 0.12], [0.30, 0.30, 0.32]];
    this.lamps = [[MID.x, MID.y, 1.5, 0]];
    coats.forEach((c, i) => this.npcs.push(new Npc(this, MID.x + 12 + 3 * i, MID.y, wear("jacket", c, BLACK, JEANS, (i * 2 + 1) % 5, i, i === 1 || i === 4 ? "long" : "short", { hat: i !== 1, fem: i === 1 || i === 4, tall: i === 2 ? 0.8 : 1, body: ["hoodie", "cardigan", "denim", "gilet", "suit"][i], tint: c.map((v) => 0.45 + 2.2 * v) as Vec }), i + 1, function* (n): Task {
      let r = 13 + 4 * i, a = i * 1.7, way = i % 2 ? -1 : 1, v = 3, want = 3, spin = 0;
      for (let next = room.time + between2(3, 9), mood = "skate"; ; ) {
        if (room.time > next) { mood = pick(["skate", "skate", "sprint", "spin", "rest", "turn"]); next = room.time + (mood === "spin" ? 3 : between2(5, 12)); if (mood === "turn" && v < 3.6) way = -way; want = mood === "sprint" ? 5 : mood === "rest" || mood === "spin" ? 0 : 3.2; n.doing = mood; }
        v += (want - v) * (1 - Math.exp(-room.dt * 1.1)); a += way * v * room.dt / r; r += Math.sin(room.time * 0.11 + i * 2) * 0.35 * room.dt;
        n.x = MID.x + r * Math.cos(a); n.y = MID.y + r * Math.sin(a); if (mood === "spin" && v < 0.8) spin += 7 * room.dt; else spin *= Math.exp(-room.dt * 3); n.dir += wrap(a + way * Math.PI / 2 + spin - n.dir) * (1 - Math.exp(-room.dt * 12));
        const q = Math.sin(room.time * (1.6 + v * 0.35) + i * 2) * Math.min(1, v / 2), p = stand(n.x, n.y, n.dir, room.time, i, { talk: mood === "rest" }), c = Math.cos(n.dir), s = Math.sin(n.dir), at = (f: number, d: number, z: number): Vec => [n.x + c * f - s * d, n.y + s * f + c * d, -0.8 + z], k = Math.min(1, v / 2);
        if (k > 0.05) Object.assign(p, { drop: 0.09 * k, bend: 0.38 * k, hands: [at(-0.28 * q, -0.32, 0.8 + 0.2 * k), at(0.28 * q, 0.32, 0.8 + 0.2 * k)], feet: [at(-0.30 * q, -0.10 - 0.16 * Math.max(0, q), 0.075 + 0.08 * Math.max(0, q)), at(0.30 * q, 0.10 + 0.16 * Math.max(0, -q), 0.075 + 0.08 * Math.max(0, -q))] });
        n.be(k > 0.05 ? "skate" : "stand", p, 0.5); yield;
      }
    })));
  }
}
