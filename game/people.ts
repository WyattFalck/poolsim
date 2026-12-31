/*
 * People: the opponent, and whoever else is in the room. A person is a skeleton worked out here from a
 * pose; game/person.glsl gives it a body and clothes. Metres, as in game/physics.ts; z = 0 on the cloth.
 */
import { PHYS } from "./physics";
import type { TableStyle } from "./tables";

export type Vec = [number, number, number];
const { W, H } = PHYS;
export const FLOOR = -0.8;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (k: number) => { k = clamp(k); return k * k * (3 - 2 * k); };
const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: Vec, b: Vec): Vec => add(a, b, -1);
const blend = (a: Vec, b: Vec, t: number): Vec => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const size = (a: Vec) => Math.hypot(...a);
const unit = (a: Vec): Vec => { const l = size(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Smooth, aimless movement between -1 and 1. */
const drift = (t: number, seed: number) => 0.6 * Math.sin(t * 0.7 + seed * 5.1) + 0.4 * Math.sin(t * 1.13 + seed * 9.7);

export type Clothes = "tee" | "vest" | "jacket" | "shirt";
export type Hair = "short" | "long" | "cropped" | "bun" | "curly" | "bald";
export interface Outfit {
  top: Clothes; shirt: Vec; inner: Vec; legs: Vec; skin: Vec; hair: Vec; style: Hair;
  body?: string; tint?: Vec;                   // which modelled body they have on a good graphics card, and what its clothes are dyed with
  hat?: boolean; beard?: number; glasses?: boolean; tall?: number; girth?: number; fem?: boolean;
}
/** What a person is doing. Places are in metres in the room; feet and hands may be out of reach and are then pulled in. */
export interface Pose {
  x: number; y: number; dir: number;           // where the hips are, and which way they face
  drop: number; bend: number; twist: number;   // hips lowered by, upper body leaning forward by, and turned by (right shoulder back)
  tilt: number;                                // which way it leans: 0 straight ahead, positive to the right
  elbow: Vec;                                  // the way the right elbow points
  flat: number;                                // left hand laid flat, as for a bridge, 0 to 1
  hands: [Vec, Vec]; feet: [Vec, Vec];         // left, right
  look: Vec;                                   // the way the face points
  hold: "none" | "cue" | "glass" | "dart";
  sip?: number;                                // how far the glass is raised to the mouth and tipped, 0 to 1
  cue: [Vec, Vec];                             // tip and butt
  drawn?: boolean;                             // the cue in their hands is drawn with the table, not with them
  yawn?: number;                               // 0 to 1
  talk?: number;                               // how much they are chatting, 0 to 1
}
export type Lamp = [number, number, number, number];      // where, and how bright
export interface Person { pose: Pose; outfit: Outfit; light: Lamp; light2?: Lamp; seed?: number; blink?: number; face?: Face }
/** What a face is doing, each 0 to 1. wink: the left eye alone; open: the mouth; purse: lips together and forward. */
export interface Face { squint: number; wink: number; frown: number; raise: number; smile: number; grim: number; open: number; purse: number }

/** Rows of numbers for the shader: must match the list at the top of game/person.glsl. */
export const TEXELS = 31;
/** A beer glass: half its width, and how far its rim and foot are from where it is held. */
export const GLASS = { r: 0.034, top: 0.095, foot: 0.055 };
const SHOULDER = 0.18, UPPER = 0.29, FORE = 0.31, THIGH = 0.45, SHIN = 0.43, TORSO = 0.50;

/** The joint between two bones reaching from a to c, bent towards `way`; and c itself, brought within reach. */
export function joint(a: Vec, c: Vec, one: number, two: number, way: Vec): [Vec, Vec] {
  const to = sub(c, a), far = size(to), d = clamp(far, Math.abs(one - two) + 0.01, one + two - 0.002), u = unit(to);
  const along = (one * one - two * two + d * d) / (2 * d), out = Math.sqrt(Math.max(0, one * one - along * along));
  const side = unit(add(way, u, -dot(way, u)));
  return [add(add(a, u, along), side, out), add(a, u, d)];
}

/** Half the thickness of a cue this far from its tip, as a share of its length. */
const cueThick = (k: number) => mix(0.0068, 0.0150, clamp(k));
/** A hand closed round something: `at` on its middle line, `thumb` along it to the side the thumb is on, r its half thickness. The palm lies against it. */
function grasp(shoulder: Vec, at: Vec, thumb: Vec, r: number, right: boolean, one: number, two: number, way: Vec): { elbow: Vec; hand: Vec; held: Vec } {
  let palm = at, out: Vec = [0, 0, 0], arm = joint(shoulder, palm, one, two, way);
  for (let i = 0; i < 4; i++) {
    const f = unit(sub(arm[1], arm[0])), F = unit(add(f, thumb, -dot(f, thumb))), P = right ? cross(F, thumb) : cross(thumb, F);
    out = add([P[0] * (r + 0.015), P[1] * (r + 0.015), P[2] * (r + 0.015)], F, 0.012); palm = sub(at, out); arm = joint(shoulder, palm, one, two, way);
  }
  return { elbow: arm[0], hand: arm[1], held: add(arm[1], out) };
}

const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Hips, neck, shoulders and the line across them. */
export function trunk(p: Pose, k = 1) {
  const f: Vec = [Math.cos(p.dir), Math.sin(p.dir), 0], s: Vec = [-f[1], f[0], 0], lean = add([f[0] * Math.cos(p.tilt), f[1] * Math.cos(p.tilt), 0], s, Math.sin(p.tilt));
  const hip: Vec = [p.x, p.y, FLOOR + 0.925 * k - p.drop], spine: Vec = [lean[0] * Math.sin(p.bend), lean[1] * Math.sin(p.bend), Math.cos(p.bend)];
  const flat = unit(add(s, spine, -dot(s, spine))), across = unit(add([flat[0] * Math.cos(p.twist), flat[1] * Math.cos(p.twist), flat[2] * Math.cos(p.twist)], cross(flat, spine), -Math.sin(p.twist)));
  const neck = add(hip, spine, TORSO * k), shoulders = [-1, 1].map((q) => add(add(neck, spine, -0.055), across, q * SHOULDER * k)) as [Vec, Vec];
  return { f, s, hip, spine, neck, across, shoulders };
}
const TOPS: Clothes[] = ["tee", "vest", "jacket", "shirt"], STYLES: Hair[] = ["short", "long", "cropped", "bun", "curly", "bald"];

export function fill(into: Float32Array, row: number, { pose: p, outfit: o, light, light2, seed, blink }: Person) {
  const k = o.tall ?? 1, { f, s, hip, spine, neck, across, shoulders } = trunk(p, k), up: Vec = [0, 0, 1];
  const lift = unit(add(spine, up, 1.6)), head = add(add(neck, lift, 0.185 * k), f, 0.015 + 0.05 * Math.sin(p.bend)), hips = [-1, 1].map((q) => add(hip, s, q * 0.088));
  const arms = [joint(shoulders[0], p.hands[0], UPPER * k, FORE * k, add(add([0, 0, -1], across, -0.55), f, -0.45)), joint(shoulders[1], p.hands[1], UPPER * k, FORE * k, p.elbow)];
  // What the right hand is closed round, and which way that points.
  let gripR: Vec = [0, 0, 1], thickR = 0, gripL: Vec = f, item = p.cue[0], axis = p.cue[1]; const look = unit([p.look[0], p.look[1], p.look[2] + 0.16 * (p.sip ?? 0)]);
  if (p.hold !== "none") {
    let at = p.hands[1];
    if (p.hold === "cue") { gripR = unit(sub(p.cue[0], p.cue[1])); const far = dot(sub(at, p.cue[0]), gripR); at = add(p.cue[0], gripR, far); thickR = cueThick(-far / size(sub(p.cue[1], p.cue[0]))); }
    else if (p.hold === "dart") { gripR = [-f[0], -f[1], 0]; thickR = 0.006; }
    else {
      // Tipped towards the face, so that the near edge of the rim meets the lips.
      const sip = p.sip ?? 0, a = 1.05 * sip, back = unit([-look[0], -look[1], 0]), brow = cross(look, unit(cross([0, 0, 1], look)));
      gripR = [back[0] * Math.sin(a), back[1] * Math.sin(a), Math.cos(a)]; thickR = GLASS.r;
      const lips = add(add(head, look, 0.108), brow, -0.060), edge: Vec = [back[0] * Math.cos(a), back[1] * Math.cos(a), -Math.sin(a)];
      at = blend(at, add(add(lips, gripR, -GLASS.top), edge, -GLASS.r), sip);
    }
    const g = grasp(shoulders[1], at, gripR, thickR, true, UPPER * k, FORE * k, p.elbow); arms[1] = [g.elbow, g.hand];
    if (p.hold !== "cue") { item = g.held; axis = gripR; }
  }
  if (p.flat > 0.5) gripL = p.hold === "cue" ? unit(sub(p.cue[0], p.cue[1])) : unit(sub(arms[0][1], arms[0][0]));
  const legs = hips.map((a, i) => joint(a, p.feet[i], THIGH * k, SHIN * k, add(f, s, (i ? 1 : -1) * 0.12)));
  const j: Vec[] = [hip, add(hip, spine, TORSO * k * 0.66), neck, head, shoulders[0], shoulders[1], arms[0][0], arms[1][0], arms[0][1], arms[1][1], hips[0], hips[1], legs[0][0], legs[1][0], legs[0][1], legs[1][1]];
  const put = (i: number, v: readonly number[], w = 0) => into.set([v[0], v[1], v[2], w], (row * TEXELS + i) * 4);
  j.forEach((v, i) => put(i, v, [o.girth ?? 1, o.fem ? 1 : 0, o.beard ?? 0, o.glasses ? 1 : 0][i] ?? 0));
  put(16, look, STYLES.indexOf(o.style)); put(17, o.shirt, TOPS.indexOf(o.top)); put(18, o.legs, o.hat ? 1 : 0); put(19, o.skin); put(20, o.hair);
  put(21, o.inner); put(22, item, p.drawn ? 0 : { none: 0, cue: 1, glass: 2, dart: 3 }[p.hold]); put(23, axis); put(24, light, light[3]);
  put(26, light2 ?? light, light2 ? light2[3] : 0); put(27, across); put(28, [p.flat, seed ?? 0, blink ?? 0]); put(29, gripR, thickR); put(30, gripL);
}

/** From steps forward, to the right and up from the floor, to a place in the room. */
const local = (x: number, y: number, dir: number, f: number, s: number, z: number): Vec =>
  [x + Math.cos(dir) * f - Math.sin(dir) * s, y + Math.sin(dir) * f + Math.cos(dir) * s, FLOOR + z];

type Extra = Partial<Pick<Pose, "hold">> & { talk?: boolean; behind?: boolean; look?: number };
/** Standing about: shifting weight, looking round, perhaps with a drink. */
export function stand(x: number, y: number, dir: number, t: number, seed: number, e: Extra = {}): Pose {
  const sway = drift(t * 0.8, seed) * 0.022, breath = Math.sin(t * 1.5 + seed) * 0.004, X = x - Math.sin(dir) * sway, Y = y + Math.cos(dir) * sway;
  const at = (f: number, s: number, z: number) => local(x, y, dir, f, s, z), turn = (e.look ?? 0) + drift(t * 0.6, seed + 3) * 0.35;
  let sip = 0, left = at(0.05, -0.25, 0.80), right = at(0.05, 0.25, 0.80 + breath);
  if (e.behind) { left = at(-0.17, -0.05, 0.93); right = at(-0.17, 0.05, 0.95); }
  if (e.talk) { const g = Math.max(0, drift(t * 1.7, seed + 1)); left = at(0.12 + 0.16 * g, -0.22, 0.86 + 0.34 * g + 0.03 * Math.sin(t * 5 + seed)); }
  if (e.hold === "glass") { const c = (t + seed * 3.7) % 11, up = ease(c / 1.1) * ease((3.6 - c) / 1.0); sip = up; right = at(0.27, 0.13, 1.10 + breath); }
  const cue: [Vec, Vec] = [at(0.20, 0.30, 1.49), at(0.24, 0.32, 0.02)], f: Vec = [Math.cos(dir), Math.sin(dir), 0];
  if (e.hold === "cue") {
    right = at(0.22, 0.31, 1.02 + breath);
    // Now and then they chalk the tip, tilting the cue in and turning the chalk on it.
    const c = (t + seed * 5.3) % 17, k = ease(c / 0.9) * ease((4.2 - c) / 0.9); if (k > 0) { cue[0] = blend(cue[0], at(0.34, 0.08, 1.41), k); cue[1] = blend(cue[1], at(0.26, 0.34, 0.02), k); right = blend(right, blend(cue[0], cue[1], 0.42), k); const turn = Math.sin(t * 9) * 0.012 * k; left = blend(left, add(cue[0], [turn, Math.cos(t * 9) * 0.012 * k, 0.012]), k); }
  }
  return { x: X, y: Y, dir, drop: 0.012 + breath, bend: 0.03 + (e.talk ? 0.03 : 0), twist: drift(t * 0.5, seed + 7) * 0.10,
    hands: [left, right], feet: [at(0.02, -0.13, 0.075), at(0.05, 0.13, 0.075)], look: [Math.cos(dir + turn), Math.sin(dir + turn), -0.06 + 0.06 * drift(t * 0.7, seed + 5)], hold: e.hold ?? "none", sip, talk: e.talk ? 1 : 0, cue, tilt: 0, elbow: [-f[1] * 0.55 - f[0] * 0.45, f[0] * 0.55 - f[1] * 0.45, -1], flat: 0 };
}
/** On a bar stool, arms on the counter or table in front, whose top is TOP above the floor. */
export function sit(x: number, y: number, dir: number, t: number, seed: number, TOP = 1.115): Pose {
  const p = stand(x, y, dir, t, seed, { hold: "glass" }), at = (f: number, s: number, z: number) => local(x, y, dir, f, s, z), c = (t + seed * 3.7) % 13, sip = ease(c / 1.2) * ease((3.8 - c) / 1.1);
  return { ...p, sip, flat: 1, drop: -0.02, bend: mix(0.20, 0.08, sip), hands: [at(0.46, -0.14, TOP + 0.018), at(0.46, 0.14, TOP + GLASS.foot)], feet: [at(0.30, -0.12, 0.34), at(0.30, 0.12, 0.34)],
    look: [Math.cos(dir + drift(t * 0.4, seed) * 0.8), Math.sin(dir + drift(t * 0.4, seed) * 0.8), -0.05] };
}
/** Sitting on something `high` metres off the floor with nothing in front: a glass resting on the thigh, or the cue upright in one hand. */
export function perch(x: number, y: number, dir: number, t: number, seed: number, high: number, hold: "glass" | "cue"): Pose {
  const p = stand(x, y, dir, t, seed, { hold }), at = (f: number, s: number, z: number) => local(x, y, dir, f, s, z), hip = high + 0.087, low = high < 0.6, lap = hip + 0.10, turn = drift(t * 0.4, seed) * 0.45, tap = Math.max(0, Math.sin(t * 7)) * 0.02 * Number(drift(t * 0.15, seed + 60) > 0.1);
  const cue: [Vec, Vec] = [at(0.42, 0.30, 1.49), at(0.52, 0.30, 0.02)], sip = p.sip ?? 0;
  return { ...p, sip, drop: 0.925 - hip, bend: mix(low ? 0.10 : 0.16, 0.04, sip), hands: [at(0.30, -0.15, lap + 0.03), hold === "cue" ? blend(cue[0], cue[1], 0.42) : at(0.33, 0.14, lap + 0.05)], cue,
    feet: low ? [at(0.44, -0.14, 0.075), at(0.40, 0.13, 0.075 + tap)] : [at(0.32, -0.12, 0.34), at(0.30, 0.12, 0.34 + tap)], look: [Math.cos(dir + turn), Math.sin(dir + turn), -0.14] };
}
/** Small things people do while they stand with a cue. */
export const FIDGETS = ["rest", "sight", "scratch", "watch", "stretch", "yawn"] as const;
export type Fidget = typeof FIDGETS[number];
export function fidget(p: Pose, what: Fidget, much: number, t: number): Pose {
  if (much <= 0) return p; const at = (f: number, s: number, z: number) => local(p.x, p.y, p.dir, f, s, z), c = Math.cos(p.dir), s = Math.sin(p.dir), q: Pose = { ...p, cue: [...p.cue], hands: [...p.hands] };
  const face = (side: number, up: number) => { q.look = [c - s * side, s + c * side, up]; }, hold = (tip: Vec, butt: Vec, k: number) => { q.cue = [tip, butt]; q.hands[1] = blend(tip, butt, k); };
  if (what === "rest") { hold(at(0.27, 0.05, 1.49), at(0.36, 0.05, 0.02), 0.26); q.hands[0] = at(0.29, -0.01, 1.24); q.bend = 0.13; q.drop = 0.03; }                       // both hands on it
  else if (what === "sight") { hold(at(1.28, 0.02, 1.50), at(-0.18, 0.13, 1.63), 0.66); q.hands[0] = at(0.62, 0.05, 1.53); face(-0.02, -0.07); }                        // is it straight?
  else if (what === "scratch") { q.hands[0] = at(-0.01, -0.12 + 0.012 * Math.sin(t * 14), 1.70 + 0.012 * Math.cos(t * 14)); face(0.10, -0.12); }
  else if (what === "watch") { q.hands[0] = at(0.30, 0.03, 1.20); face(-0.02, -0.75); q.bend = 0.10; }
  else if (what === "stretch") { q.hands[0] = at(-0.10, -0.19, 1.03); q.bend = -0.14; q.twist = 0.32 * Math.sin(t * 1.5); q.tilt = 0; face(0.25 * Math.sin(t * 1.5), 0.22); }
  else { q.hands[0] = at(0.17, -0.01, 1.52); q.yawn = much; face(0, 0.16); }
  return { ...between(p, q, much), yawn: q.yawn };
}
/** Where three darts land, from the middle of the board: across and up. */
export const AIMS: [number, number][] = [0, 1, 2].map((n) => [0.06 * Math.sin(n * 2.4), 0.05 * Math.cos(n * 1.9)]);
/** Throwing three darts, then pausing. dart: the point of the one in the air; landed: how many are in the board. */
export function darts(x: number, y: number, dir: number, t: number, board: Vec, aims = AIMS): { pose: Pose; dart: Vec | null; landed: number } {
  const c = t % 9, n = Math.min(3, Math.floor(c / 2)), k = c - n * 2, p = stand(x, y, dir, t, 2), at = (f: number, s: number, z: number) => local(x, y, dir, f, s, z);
  if (n === 3) return { pose: { ...p, hold: "none" }, dart: null, landed: 3 };
  const raise = ease(k / 0.5), pull = ease((k - 0.7) / 0.35), go = clamp((k - 1.12) / 0.10), after = ease((k - 1.35) / 0.5);
  const aim = blend(at(0.36, 0.13, 1.60), at(0.20, 0.15, 1.62), pull), out = blend(aim, at(0.62, 0.10, 1.63), go);
  const hand = blend(blend(at(0.10, 0.25, 0.95), out, raise), at(0.10, 0.25, 0.95), after), fly = (k - 1.2) / 0.42;
  const goal: Vec = [board[0], board[1] + aims[n][0], board[2] + aims[n][1]], from = at(0.65, 0.10, 1.63);
  const dart: Vec | null = fly > 0 && fly < 1 ? add(blend(from, goal, fly), [0, 0, 1], 0.12 * fly * (1 - fly) * 4) : null;
  return { dart, landed: n + Number(fly >= 1), pose: { ...p, twist: -0.45, bend: 0.10, hold: k < 1.2 ? "dart" : "none", elbow: blend(p.elbow, [Math.cos(dir) * 0.7, Math.sin(dir) * 0.7, -0.6], raise * (1 - after)), hands: [at(-0.02, -0.26, 0.82), hand], feet: [at(-0.28, -0.10, 0.075), at(0.16, 0.08, 0.075)], look: [Math.cos(dir), Math.sin(dir), 0] } };
}

/**
 * Bent over a shot. ball: the cue ball; dir: the way they stand to; tip and butt: the cue as it lies. The feet stay where they
 * are while the body turns with the cue, so that small changes of aim do not send it through them. They stay outside the table,
 * whose edges are `mid` ± (1.26, 0.70).
 */
export function shooting(ball: Vec, dir: number, tip: Vec, butt: Vec, mid: Vec = [W / 2, H / 2, 0]): Pose {
  const aim = Math.atan2(tip[1] - butt[1], tip[0] - butt[0]), pose = lying(ball, aim, tip, butt, mid); if (Math.abs(wrap(aim - dir)) < 1e-4) return pose;
  const back = unit(sub(butt, tip)), c = Math.cos(dir), s = Math.sin(dir), flat = Math.hypot(back[0], back[1]), turn = (v: Vec): Vec => [-c * flat * v[0], -s * flat * v[0], back[2] * v[0]], d = size(sub(tip, ball)), from = add(ball, turn([d, 0, 0]));
  pose.feet = lying(ball, dir, from, add(from, turn([1, 0, 0]), PHYS.CUE), mid).feet; return pose;
}
function lying(ball: Vec, dir: number, tip: Vec, butt: Vec, mid: Vec): Pose {
  // The body stands to the left of the cue and leans across, so the head is over it and the cue passes clear beside the hip.
  // The further the ball is from the edge the flatter they lie; at a full stretch the hand is at the very end of the cue.
  const reach = outside(ball, dir, mid), LEFT = mix(0.35, 0.20, clamp((reach - 1.6) / 0.5)), f: Vec = [Math.cos(dir), Math.sin(dir), 0], beside: Vec = [ball[0] + f[1] * LEFT, ball[1] - f[0] * LEFT, 0];
  const edge = Math.max(reach, outside(beside, dir, mid)), far = clamp((edge - 0.75) / 0.6), full = clamp((edge - 1.6) / 0.5), over = clamp((edge - 1.9) / 0.3), back = Math.max(1.02, edge + mix(0.27, 0.12, far) - 0.07 * full - 0.16 * over), x = beside[0] - f[0] * back, y = beside[1] - f[1] * back;
  const at = (a: number, s: number, z: number) => local(x, y, dir, a, s, z), along = unit(sub(butt, tip)), drawn = Math.hypot(tip[0] - ball[0], tip[1] - ball[1]) - 0.036;
  /** The place on the cue this far behind the ball, before the cue is drawn back; it moves with the cue. */
  const on = (d: number) => add(tip, along, clamp(d - 0.036, 0, PHYS.CUE - 0.02));
  const pose: Pose = { x, y, dir, drop: mix(0.045, -0.055, over), bend: mix(0.89, 1.24, far), twist: mix(0.62, -0.35, full), tilt: mix(0.50, 0.30, far) - 0.24 * full, elbow: add([-f[0], -f[1], 0.35], [-f[1], f[0], 0], 1.10), flat: 1,
    hands: [tip, tip], feet: [at(mix(0.20, -0.17, over), -0.16, 0.075 + 0.05 * over), at(mix(-0.27, -0.33, over), 0.10, 0.075 + 0.05 * over)], look: [f[0], f[1], -0.10], hold: "cue", cue: [tip, butt] };
  // The feet stay on the floor beside the table: they go no further in than its overhang.
  for (const v of pose.feet) for (let i = 0; i < 40 && Math.abs(v[0] - mid[0]) < 1.26 - 0.08 && Math.abs(v[1] - mid[1]) < 0.70 - 0.08; i++) { v[0] -= f[0] * 0.02; v[1] -= f[1] * 0.02; }
  const { shoulders } = trunk(pose), behind = (v: Vec) => (ball[0] - v[0]) * f[0] + (ball[1] - v[1]) * f[1];
  // The right elbow is behind the shoulder and a little out, with the forearm hanging from it to the cue; the left arm is nearly straight.
  // The left hand lies beside the cue, which runs in the V between its thumb and first finger.
  pose.hands = [add(add(on(Math.max(0.24, behind(shoulders[0]) - 0.60) - drawn), [-f[1], f[0], 0], -0.030), [0, 0, -0.018]), on(Math.min(PHYS.CUE - 0.02, behind(shoulders[1]) + mix(0.33, 0.27, far)))];
  // At a cushion the hand rests on the rail.
  const l = pose.hands[0], out = Math.max(Math.abs(l[0] - mid[0]) - W / 2, Math.abs(l[1] - mid[1]) - H / 2); l[2] = Math.max(l[2], mix(0.004, 0.054, clamp(out / 0.05 + 0.8)));
  return pose;
}
/** How far behind the ball the outer edge of the table is. */
export function outside(ball: Vec, dir: number, mid: Vec = [W / 2, H / 2, 0]): number {
  const bx = -Math.cos(dir), by = -Math.sin(dir), x = ball[0] - mid[0], y = ball[1] - mid[1];
  return Math.min(bx > 0 ? (1.26 - x) / bx : bx < 0 ? (-1.26 - x) / bx : 9, by > 0 ? (0.70 - y) / by : by < 0 ? (-0.70 - y) / by : 9);
}
export function between(a: Pose, b: Pose, t: number): Pose {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const two = (p: [Vec, Vec], q: [Vec, Vec]): [Vec, Vec] => [blend(p[0], q[0], t), blend(p[1], q[1], t)];
  const cue = two(a.cue, b.cue); cue[1] = add(cue[0], unit(sub(cue[1], cue[0])), PHYS.CUE);       // it does not shrink on the way
  const hands = two(a.hands, b.hands);
  if (a.hold === "cue" && b.hold === "cue") {
    // The right hand never lets go: it carries the cue, which turns in it. Getting down on a shot they level the cue before it goes out over the
    // table, and getting up they bring it back before standing it up; the left hand goes over the rail.
    const way = (p: Pose) => unit(sub(p.cue[0], p.cue[1])), along = (p: Pose) => dot(sub(p.cue[0], p.hands[1]), way(p)), down = b.flat - a.flat, much = clamp(Math.abs(down) * 2 - 1), over = Math.sin(Math.PI * t) * much;
    const turned = mix(t, down > 0 ? ease(t / 0.5) : 1 - ease((1 - t) / 0.5), much), carried = mix(t, down > 0 ? ease((t - 0.12) / 0.88) : 1 - ease((1 - t - 0.12) / 0.88), much), to = unit(blend(way(a), way(b), turned));
    hands[1] = add(blend(a.hands[1], b.hands[1], carried), [0, 0, 0.10 * over]); hands[0] = add(hands[0], [0, 0, 0.16 * over]);
    cue[0] = add(hands[1], to, mix(along(a), along(b), t)); cue[1] = add(cue[0], to, -PHYS.CUE);
  }
  return { x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), dir: a.dir + wrap(b.dir - a.dir) * t, drop: mix(a.drop, b.drop, t), bend: mix(a.bend, b.bend, t), twist: mix(a.twist, b.twist, t),
    tilt: mix(a.tilt, b.tilt, t), elbow: blend(a.elbow, b.elbow, t), flat: mix(a.flat, b.flat, t),
    hands, feet: two(a.feet, b.feet), look: unit(blend(a.look, b.look, t)), hold: b.hold, sip: mix(a.sip ?? 0, b.sip ?? 0, t), talk: mix(a.talk ?? 0, b.talk ?? 0, t), cue };
}

/** Turn a standing pose into walking. step: how far through the stride; much: 0 standing to 1 at full pace. */
export function stride(pose: Pose, step: number, much: number) {
  if (much < 0.03) return;
  const at = (f: number, s: number, z: number) => local(pose.x, pose.y, pose.dir, f, s, z), q = Math.sin(step), c = Math.cos(step);
  const foot = (q: number, c: number, side: number) => at(0.29 * q, side, 0.075 + 0.085 * Math.max(0, c) + 0.03 * Math.max(0, -q));
  pose.feet = [blend(pose.feet[0], foot(q, c, -0.085), much), blend(pose.feet[1], foot(-q, -c, 0.085), much)];
  pose.hands[0] = blend(pose.hands[0], at(-0.23 * q + 0.04, -0.24, 0.83 + 0.04 * Math.abs(q)), much);
  if (pose.hold === "none") pose.hands[1] = blend(pose.hands[1], at(0.23 * q + 0.04, 0.24, 0.83 + 0.04 * Math.abs(q)), much);
  pose.drop = mix(pose.drop, 0.035 + 0.016 * Math.cos(2 * step), much); pose.twist = mix(pose.twist, 0.13 * q, much); pose.bend = mix(pose.bend, 0.06, much);
  if (pose.hold === "cue") for (const v of [pose.hands[1], ...pose.cue]) v[2] += 0.14 * much;
}

/* The opponent ------------------------------------------------------- */
const PATH = { x: 1.26 + 0.42, y: 0.70 + 0.42 }, ROUND = 4 * (PATH.x + PATH.y);
/** A place on the walk round the table, s metres along it, and `out` metres further from the table. */
export function walkway(s: number, out = 0): { x: number; y: number } {
  s = ((s % ROUND) + ROUND) % ROUND; const { x: a, y: b } = PATH, X = W / 2, Y = H / 2;
  if (out) { const p = walkway(s); return { x: X + (p.x - X) * (1 + out / a), y: Y + (p.y - Y) * (1 + out / b) }; }
  if (s < 2 * a) return { x: X - a + s, y: Y - b };
  s -= 2 * a; if (s < 2 * b) return { x: X + a, y: Y - b + s };
  s -= 2 * b; if (s < 2 * a) return { x: X + a - s, y: Y + b };
  return { x: X - a, y: Y + b - (s - 2 * a) };
}
export function nearestOnWalkway(x: number, y: number): number {
  let best = 0, far = Infinity;
  for (let s = 0; s < ROUND; s += 0.05) { const p = walkway(s), d = Math.hypot(p.x - x, p.y - y); if (d < far) { far = d; best = s; } }
  return best;
}
const shortWay = (from: number, to: number) => { let d = (((to - from) % ROUND) + ROUND) % ROUND; if (d > ROUND / 2) d -= ROUND; return d; };
const PACE = 2.0;
export const ASIDE = 0.45;

/** Turn the face to a place in the room, as far as a neck goes. much: 0 leaves it alone. */
export function gaze(p: Pose, at: Vec, much = 1): Pose {
  if (much <= 0) return p; const { f, spine, neck } = trunk(p), head = add(add(neck, unit(add(spine, [0, 0, 1], 1.6)), 0.185), f, 0.015 + 0.05 * Math.sin(p.bend)), to = sub(at, head);
  const yaw = Math.max(-1.2, Math.min(1.2, wrap(Math.atan2(to[1], to[0]) - p.dir))), pitch = Math.max(-1.0, Math.min(0.5, Math.atan2(to[2], Math.hypot(to[0], to[1])))), c = Math.cos(pitch);
  return { ...p, look: unit(blend(p.look, [c * Math.cos(p.dir + yaw), c * Math.sin(p.dir + yaw), Math.sin(pitch)], much)) };
}
/** target: where the ball they are playing at is. */
export interface Shot3 { ball: Vec; dir: number; tip: Vec; butt: Vec; target?: Vec }
/** Walks round the table to each shot, bends down to it, plays it and stands back to watch yours. */
export class Opponent {
  x = W / 2; y = -1.0; dir = Math.PI / 2;
  /** 0 standing, 1 down on the shot. */
  low = 0;
  /** Where on the walk round the table they are, and are going. */
  where = 0; goal = 0;
  /** How far back from the table they stand. */
  /** How much they are looking at the ball they are playing at, 0 to 1, and where it is. */
  eyeing = 0; private target: Vec | null = null;
  private still = 0; private pause = 5; private what: Fidget = "rest"; private much = 0;
  private from: Pose | null = null; private mixed = 1;
  private out = 0; private step = 0; private speed = 0; private at: Pose | null = null;
  constructor() { this.place(nearestOnWalkway(W / 2, 3)); }
  place(s: number) { this.where = this.goal = s; this.out = ASIDE; Object.assign(this, walkway(s, ASIDE)); this.low = 0; }

  /** Take over from where a break ended. */
  rejoin(from: { x: number; y: number; dir: number; pose: Pose }) { this.place(nearestOnWalkway(from.x, from.y)); this.x = from.x; this.y = from.y; this.dir = from.dir; this.from = from.pose; this.mixed = 0; this.speed = 0; this.still = this.much = 0; }

  /** Seconds to get to a shot and settle over it. */
  timeTo(shot: Shot3): number {
    const goal = shooting(shot.ball, shot.dir, shot.tip, shot.butt), s = nearestOnWalkway(goal.x, goal.y);
    return Math.min(3.2, Math.abs(shortWay(this.where, s)) / PACE + 0.3) + 1.1;
  }
  /** Where to wait during your shot: far enough off for you to see their face, and to one side of where you look. They stay put unless it is the start of your turn or you come near. */
  static waiting(you: { x: number; y: number; aim: number }, now: number, start = false): number {
    const at = walkway(now, ASIDE); if (!start && Math.hypot(at.x - you.x, at.y - you.y) > 1.7) return now;
    let best = now, most = -Infinity;
    for (let s = 0; s < ROUND; s += 0.1) {
      const q = walkway(s, ASIDE), d = Math.hypot(q.x - you.x, q.y - you.y), off = Math.abs(wrap(Math.atan2(q.y - you.y, q.x - you.x) - you.aim)), score = Math.min(d, 3.3) - 4 * Math.abs(off - 0.36) - 0.06 * Math.abs(shortWay(now, s));
      if (score > most) { most = score; best = s; }
    }
    return best;
  }

  /** shot: the shot to play, or null to walk to `wait` and watch the ball. down: whether to be bent over it. */
  update(dt: number, t: number, shot: Shot3 | null, down: boolean, wait: number, watch: { x: number; y: number }): Pose {
    const over = shot && shooting(shot.ball, shot.dir, shot.tip, shot.butt), goal = this.goal = over ? nearestOnWalkway(over.x, over.y) : wait;
    const left = shortWay(this.where, goal), up = this.low < 0.02, hurry = PACE * Math.max(1, Math.abs(left) / 5);
    const want = up && Math.abs(left) > 0.02 ? Math.sign(left) * Math.min(hurry, Math.abs(left) * 3 + 0.15) : 0;
    this.speed += (want - this.speed) * (1 - Math.exp(-dt * 7)); if (up) this.where += Math.abs(this.speed * dt) > Math.abs(left) && want ? left : this.speed * dt;
    const step = Math.max(-1.1 * dt, Math.min(1.1 * dt, (over || !up ? 0 : ASIDE) - this.out)); this.out += step;
    const p = walkway(this.where, this.out), close = !!over && Math.abs(left) < 0.25 && this.out < 0.05, near = 1 - Math.exp(-dt * 9);
    // Cut the corners of the walk, and face the way of travel or the table.
    const ahead = walkway(this.where + Math.sign(this.speed) * 0.3), moving = clamp(Math.max(Math.abs(this.speed), Math.abs(step) / Math.max(dt, 1e-3)) / 0.7), ox = this.x, oy = this.y;
    this.x = mix(this.x, p.x, near); this.y = mix(this.y, p.y, near);
    const facing = Math.atan2(watch.y - this.y, watch.x - this.x), way = Math.atan2(ahead.y - this.y, ahead.x - this.x);
    const to = close ? shot!.dir : moving > 0.35 ? way : facing;
    this.dir += wrap(to - this.dir) * (1 - Math.exp(-dt * 7));
    this.step += Math.hypot(this.x - ox, this.y - oy) * 4.3;
    this.low = clamp(this.low + (over && down && close && Math.abs(this.speed) < 0.6 ? dt / 1.1 : -dt / 0.9));
    const pose = stand(this.x, this.y, this.dir, t, 4, { hold: "cue", look: moving > 0.35 ? 0 : wrap(facing - this.dir) * 0.6 });
    stride(pose, this.step, moving);
    // Left standing for a while, they do one small thing or another.
    this.still = moving < 0.1 && !over && this.low <= 0 ? this.still + dt : 0; if (this.still <= 0) this.pause = 3 + 4 * Math.random();
    if (this.still > this.pause + 4.2) { this.still = 0.001; this.pause = 4 + 7 * Math.random(); } else if (this.still > this.pause && this.much <= 0) { const other = FIDGETS.filter((k) => k !== this.what); this.what = other[Math.floor(Math.random() * other.length)]; }
    this.much = clamp(this.much + (this.still > this.pause ? dt : -dt) / 0.7);
    if (over) this.at = over;
    // From when they stand to the shot until they get up again, they watch the ball they are playing at.
    const watching = !!shot?.target && (close || this.low > 0); this.eyeing = clamp(this.eyeing + (watching ? dt : -dt) / 0.45);
    if (shot?.target) this.target = this.target && this.eyeing > 0.05 ? blend(this.target, shot.target, 1 - Math.exp(-dt * 14)) : shot.target;
    let now = this.at && this.low > 0 ? between(pose, this.at, ease(this.low)) : fidget(pose, this.what, ease(this.much), t);
    if (this.mixed < 1 && this.from) { this.mixed = Math.min(1, this.mixed + dt / 0.5); now = between(this.from, now, ease(this.mixed)); }
    return this.target ? gaze(now, this.target, ease(this.eyeing)) : now;
  }
}

/* Clothes ------------------------------------------------------------ */
export const SKIN: Vec[] = [[0.50, 0.285, 0.190], [0.36, 0.185, 0.110], [0.115, 0.054, 0.030], [0.58, 0.365, 0.265], [0.22, 0.105, 0.058]];
export const HAIR: Vec[] = [[0.014, 0.009, 0.007], [0.075, 0.036, 0.015], [0.30, 0.175, 0.070], [0.24, 0.23, 0.22], [0.16, 0.045, 0.014]];
export const JEANS: Vec = [0.024, 0.042, 0.085], BLACK: Vec = [0.013, 0.013, 0.015], TAN: Vec = [0.17, 0.12, 0.07], WHITE: Vec = [0.55, 0.54, 0.51];
/** The opponent dresses for the place. */
export const OPPONENT: Record<TableStyle, Outfit> = {
  blue: { top: "shirt", shirt: [0.085, 0.014, 0.014], inner: BLACK, legs: JEANS, skin: SKIN[0], hair: HAIR[0], style: "short", beard: 0.55, body: "red", tint: [0.75, 0.62, 0.62] },
  green: { top: "vest", shirt: WHITE, inner: [0.014, 0.014, 0.018], legs: BLACK, skin: SKIN[0], hair: HAIR[0], style: "short", beard: 0.25, body: "vest" },
  ice: { top: "jacket", shirt: [0.30, 0.060, 0.014], inner: [0.03, 0.035, 0.05], legs: [0.02, 0.024, 0.03], skin: SKIN[0], hair: HAIR[0], style: "short", beard: 0.55, hat: true, girth: 1.08, body: "gilet" },
};

/** Eyes shut for a moment every few seconds, 0 to 1. */
export function blinking(t: number, seed: number): number {
  const every = 3.1 + (seed * 1.37) % 2.4, c = (t + seed * 2.3) % every; return c < 0.16 ? Math.sin(Math.PI * c / 0.16) : 0;
}

/** How someone feels about a shot just played, -1 to 1. theirs: they played it themselves. */
export function feeling(theirs: boolean, r: { foul: string | null; made: number }, won: boolean | null): number {
  if (won !== null) return won ? 1 : -1;
  return theirs ? (r.foul ? -0.9 : r.made ? 0.8 : -0.6) : r.foul ? 0.6 : r.made ? -0.35 : 0.2;
}
const LASTS = 5;
/** The head and shoulders after a shot: two nods for a good one; for a bad one the head hangs and shakes. */
export function react(p: Pose, mood: number, ago: number): Pose {
  const much = Math.abs(mood) * ease(ago / 0.4) * ease((LASTS - ago) / 1.5) * (1 - clamp(p.flat)) * (p.hold === "dart" ? 0 : 1) * (1 - (p.sip ?? 0)); if (much < 0.01) return p;
  const shake = mood < 0 ? 0.42 * much * Math.sin(ago * 5.2) * ease((3.2 - ago) / 0.8) : 0, nod = mood > 0 ? 0.05 - 0.34 * Math.sin(Math.min(ago, 1.8) / 1.8 * 2 * Math.PI) ** 2 : -0.42, c = Math.cos(shake), s = Math.sin(shake), [x, y, z] = p.look;
  return { ...p, look: unit([x * c - y * s, x * s + y * c, z + nod * much]), bend: p.bend + (mood < 0 ? 0.13 : -0.03) * much };
}
/** The face that goes with a pose: eyes narrowed over a shot, one shut to throw a dart, lips to the glass, and small changes besides. mood fades in the five seconds after it was felt. */
export function expression(p: Pose, t: number, seed: number, mood = 0, ago = 9): Face {
  const aim = p.hold === "cue" && p.flat > 0.5 ? ease((p.bend - 0.45) / 0.4) : 0, dart = p.hold === "dart" ? ease((p.hands[1][2] - FLOOR - 1.2) / 0.35) : 0, busy = Math.max(aim, dart), sip = p.sip ?? 0;
  const felt = mood * ease(ago / 0.35) * ease((LASTS - ago) / 1.5) * (1 - busy), idle = (1 - busy) * (1 - sip), talk = (p.talk ?? 0) * idle * ease(drift(t * 0.9, seed + 11) * 1.4 + 0.75);
  const say = Math.max(0, 0.45 + 0.55 * Math.sin(t * 11 + seed) * Math.sin(t * 6.3 + seed * 2)), now = (rate: number, n: number, over: number) => ease((drift(t * rate, seed + n) - over) / 0.35);
  return {
    squint: clamp(0.80 * aim + 0.8 * (p.yawn ?? 0) + 0.55 * dart + 0.35 * sip + 0.25 * Math.max(0, felt)), wink: Math.max(dart, aim * (seed % 3 === 1 ? 0.55 : 0)), frown: clamp(0.65 * aim + 0.45 * dart + 0.8 * Math.max(0, -felt) + 0.45 * idle * now(0.31, 21, 0.40)),
    raise: clamp(0.55 * talk * now(0.8, 31, 0.1) + 0.75 * idle * now(0.23, 41, 0.45) + 0.35 * Math.max(0, felt)), smile: clamp(0.95 * Math.max(0, felt) + 0.65 * idle * now(0.27, 51, 0.20) + 0.25 * talk), grim: clamp(0.9 * Math.max(0, -felt)),
    open: clamp(0.95 * (p.yawn ?? 0) + 0.55 * talk * say + 0.40 * sip + 0.15 * Math.max(0, felt)), purse: clamp(0.25 * aim + 0.45 * dart + 0.45 * sip),
  };
}
