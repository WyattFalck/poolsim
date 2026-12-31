/*
 * What the opponent does while you keep potting: goes to the bar for a drink and sits down with it, watches the
 * others, sits in the player's chair, and so on. Called back, they put down what they have and return to the table.
 */
import { MID, Npc, type Room, type Task } from "./npc";
import { PHYS } from "./physics";
import { ASIDE, FLOOR, nearestOnWalkway, perch, stand, walkway, gaze, type Outfit, type Pose, type Vec } from "./people";
import { ORDER_SEATS as BAR_SEATS, SIDE_TABLES, type Spot } from "./rooms";
import type { TableStyle } from "./tables";

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y), toward = (a: Spot, b: Spot) => Math.atan2(b.y - a.y, b.x - a.x), { CUE, H } = PHYS;
/** What there is to do in each place, the first thing first. */
export const BREAKS: Record<TableStyle, string[]> = { blue: ["stool", "darts", "game", "chat"], green: ["chair", "crowd"], ice: ["bench", "view"] };
const BENCHES: Spot[] = [0.7, 2.4, 3.9, 5.5].map((a) => ({ x: MID.x + 6.4 * Math.cos(a), y: MID.y + 6.4 * Math.sin(a) }));
const SEED = 4, LEISURE = ["order", "perch", "watch", "chat"], between = (a: number, b: number) => a + (b - a) * Math.random();

export class Break {
  readonly who: Npc;
  /** Their cue, while it leans against something: tip and butt. */
  cue: [Vec, Vec] | null = null;
  /** Whether they are wanted at the table, and whether they are there again. */
  wanted = false; done = false;
  /** When they last looked over to see how the table stands. */
  checked: number;
  private next: number; private much = 0;
  /** ball: what they look at when they check on the table. */
  constructor(readonly room: Room, readonly kind: string, from: { x: number; y: number; dir: number; pose: Pose }, outfit: Outfit, private ball: () => Spot = () => MID) {
    this.checked = room.time - 9; this.next = room.time + between(10, 16);
    const n = this.who = new Npc(room, from.x, from.y, outfit, SEED, () => this.run()); n.dir = from.dir; n.pose = from.pose; n.doing = kind;
  }
  update() { if (!this.done) this.who.update(); }
  /** Let go of the seat and the order, when it is all called off. */
  cancel() { this.leave(); this.done = true; }
  private leave() { const r = this.room; r.orders = r.orders.filter((o) => o.who !== this.who); for (const [k, v] of r.taken) if (v === this.who) r.taken.delete(k); }

  private *run(): Task {
    const does: Record<string, () => Task> = { stool: () => this.stool(), darts: () => this.watch({ x: 3.25, y: 0.6 }, { x: 5.9, y: 0.6 }), game: () => this.watch({ x: MID.x - 0.3, y: -1.22 }, { x: MID.x, y: SIDE_TABLES[0] + H / 2 }), chat: () => this.chat(),
      chair: () => this.seat([{ x: -2.21, y: 0.02 }, { x: -2.21, y: 1.10 }], 0.47), crowd: () => this.crowd(), bench: () => this.seat(BENCHES, 0.48), view: () => this.view() };
    yield* does[this.kind](); this.leave();
    const n = this.who, s = walkway(nearestOnWalkway(n.x, n.y), ASIDE); if (gap(n, s) > 0.05) yield* this.go(s, "cue", true); this.done = true;
  }
  private get off() { return () => this.wanted; }
  private *go(to: Spot, hold: Pose["hold"], home = false): Task { yield* this.who.walk(to, hold, this.wanted ? 1.8 : 1.25, home ? undefined : this.off); }
  /** Take up a pose, turning to face that way, for so long or until called. */
  private *keep(key: string, seconds: number, dir: number, pose: () => Pose, took = 0.5, always = false, until?: () => boolean): Task {
    const n = this.who, r = this.room;
    const looking = () => LEISURE.includes(key) && r.time - this.checked < 3;      // a look is always finished
    for (const end = r.time + seconds; (r.time < end || looking()) && (always || !this.wanted) && !until?.(); ) { 
      let to = dir, p = pose();
      if (LEISURE.includes(key)) {                             // every 10 to 25 seconds they look over at the table, turning round if they must
        const sipping = (r.time + SEED * 3.7) % 11, free = p.hold !== "glass" || sipping > 3.7 && sipping < 8;       // see stand(): not just before a sip
        if (r.time > this.next && free) { this.checked = r.time; this.next = r.time + between(10, 17); }
        const b = this.ball(), over = r.time - this.checked < 2.8, way = toward(n, b); this.much = Math.max(0, Math.min(1, this.much + (over ? r.dt : -r.dt) / 0.5));
        if (over && Math.abs(wrap(way - dir)) > 0.9) to = way; const k = this.much * this.much * (3 - 2 * this.much) * (1 - (p.sip ?? 0));
        p = gaze({ ...p, bend: p.bend + (key === "perch" ? 0.16 : 0.05) * k }, [b.x, b.y, 0.03], k);
      }
      n.turn(to, 6); n.be(key, p, took); yield;
    }
  }
  private stood(hold: Pose["hold"], talk = false) { const n = this.who; return stand(n.x, n.y, n.dir, this.room.time, SEED, { hold, talk }); }

  private *stool(): Task {
    const n = this.who, r = this.room, free = [0, 1, 5, 6, 2, 4].filter((i) => !r.taken.has("bar" + i)); if (!free.length) return yield* this.watch({ x: 3.25, y: 0.6 }, { x: 5.9, y: 0.6 });
    const i = free.filter((k) => k < 2 || k > 4).sort((a, b) => gap(n, BAR_SEATS[a]) - gap(n, BAR_SEATS[b]))[0] ?? free[0], seat = BAR_SEATS[i], y = seat.y - 0.39, by = { x: -1.40, y: y + 0.10 }, front = { x: seat.x + 0.42, y: seat.y };
    r.taken.set("bar" + i, n); yield* this.go(by, "cue"); if (this.wanted) return;
    // The cue leans on the edge of the counter, its butt on the floor.
    const butt: Vec = [-1.66, y - 0.10, FLOOR + 0.015], edge: Vec = [-1.97, y - 0.10, 0.33], d = edge.map((v, k) => v - butt[k]), l = Math.hypot(...d), leaning: [Vec, Vec] = [butt.map((v, k) => v + d[k] / l * CUE) as Vec, butt];
    const lean = (hold: Pose["hold"]) => { const p = this.stood(hold); p.cue = leaning; p.hands[1] = leaning[1].map((v, k) => v + (leaning[0][k] - v) * 0.70) as Vec; p.bend = 0.22; p.look = [-0.85, 0, -0.5]; return p; };
    const reach = (hold: Pose["hold"]) => { const p = this.stood(hold); p.hands[1] = [-1.93, y + 0.16, 0.42]; p.bend = 0.20; p.sip = 0; p.look = [-0.9, 0.05, -0.42]; return p; };
    yield* this.keep("lean", 1.0, Math.PI, () => lean("cue"), 0.7, true); this.cue = leaning;
    n.glass = 0; r.orders.push({ who: n, y: seat.y }); yield* this.keep("order", 25, Math.PI, () => this.stood("none", true), 0.5, false, () => n.glass > 0 && r.time - this.checked > 3); r.orders = r.orders.filter((o) => o.who !== n);
    if (n.glass > 0) {
      yield* this.keep("take", 0.55, Math.PI, () => reach("none"), 0.45, true); yield* this.keep("lift", 0.4, Math.PI, () => reach("glass"), 0.3, true);
      yield* this.go(front, "glass"); const face = toward(seat, MID);
      if (!this.wanted) {
        for (; !this.wanted && Math.abs(wrap(face - n.dir)) > 0.15; ) yield* this.keep("turn", 0.05, face, () => this.stood("glass"));
        n.x = seat.x; n.y = seat.y; yield* this.keep("perch", 45 + 35 * Math.random(), face, () => perch(seat.x, seat.y, n.dir, r.time, SEED, 0.858, "glass"), 1.0);
        n.x = front.x; n.y = front.y; yield* this.keep("rise", 0.6, face, () => this.stood("glass"), 0.6, true);
      }
      yield* this.go(by, "glass", true); yield* this.keep("put", 0.5, Math.PI, () => reach("glass"), 0.4, true); n.glass = 0;
    }
    yield* this.keep("fetch", 0.55, Math.PI, () => lean("none"), 0.45, true); this.cue = null; yield* this.keep("lean", 0.1, Math.PI, () => lean("cue"), 0.01, true);
  }
  /** Sit down facing the table, the cue upright in one hand. */
  private *seat(seats: Spot[], high: number): Task {
    const n = this.who, r = this.room, seat = [...seats].sort((a, b) => gap(n, a) - gap(n, b))[0], face = seats === BENCHES ? toward(seat, MID) : 0, front = { x: seat.x + 0.48 * Math.cos(face), y: seat.y + 0.48 * Math.sin(face) };
    yield* this.go(front, "cue"); while (!this.wanted && Math.abs(wrap(face - n.dir)) > 0.15) yield* this.keep("turn", 0.05, face, () => this.stood("cue")); if (this.wanted) return;
    n.x = seat.x; n.y = seat.y; yield* this.keep("perch", 30 + 30 * Math.random(), face, () => perch(seat.x, seat.y, n.dir, r.time, SEED, high, "cue"), 1.0);
    n.x = front.x; n.y = front.y; yield* this.keep("rise", 0.7, face, () => this.stood("cue"), 0.7, true);
  }
  private *watch(at: Spot, what: Spot): Task { yield* this.go(at, "cue"); yield* this.keep("watch", 12 + 10 * Math.random(), toward(at, what), () => this.stood("cue")); }
  private *chat(): Task {
    const n = this.who, friend = this.room.npcs.filter((o) => ["talk", "pub", "bar"].includes(o.doing) && o.x < 5.2).sort((a, b) => gap(a, n) - gap(b, n))[0]; if (!friend) return yield* this.watch({ x: 3.25, y: 0.6 }, { x: 5.9, y: 0.6 });
    const a = toward(friend, n), at = { x: friend.x + 0.85 * Math.cos(a), y: friend.y + 0.85 * Math.sin(a) };
    yield* this.go(at, "cue"); yield* this.keep("chat", 10 + 10 * Math.random(), toward(at, friend), () => this.stood("cue", true));
  }
  /** Turn to the seats and wave. */
  private *crowd(): Task {
    const n = this.who, out = toward(MID, n), r = this.room;
    yield* this.keep("wave", 4.5, out, () => { const p = this.stood("cue"), c = Math.cos(n.dir), s = Math.sin(n.dir), w = 0.10 * Math.sin(r.time * 7), f = 0.16, d = -0.34 + w; p.hands[0] = [n.x + c * f - s * d, n.y + s * f + c * d, FLOOR + 1.78]; p.look = [c, s, 0.18]; return p; });
    yield* this.watch({ x: n.x, y: n.y }, MID);
  }
  /** A few steps off, to look at the mountains. */
  private *view(): Task { const n = this.who, a = toward(MID, n), at = { x: n.x + 1.4 * Math.cos(a), y: n.y + 1.4 * Math.sin(a) }; yield* this.watch(at, { x: at.x + Math.cos(a), y: at.y + Math.sin(a) }); }
}
