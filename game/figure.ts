/*
 * Moves a modelled person: from a pose (game/people.ts) and the bones of a body (game/assets/people) to where each
 * bone goes. A body stands at rest facing its own first axis, with its right along the second and up along the third.
 */
import { PHYS } from "./physics";
import { FLOOR, GLASS, joint, trunk, type Person, type Vec } from "./people";

export interface Bone { name: string; parent: number; at: Vec }
/** A turn, as where it sends the three axes, and a shift. */
export type Move = [Vec, Vec, Vec, Vec];
type Turn = [Vec, Vec, Vec];

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a: number, b: number, t: number) => a + (b - a) * t;
const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a: Vec, b: Vec): Vec => add(a, b, -1);
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const size = (a: Vec) => Math.hypot(...a), unit = (a: Vec): Vec => { const l = size(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const turned = (m: Turn | Move, v: Vec): Vec => [0, 1, 2].map((i) => m[0][i] * v[0] + m[1][i] * v[1] + m[2][i] * v[2]) as Vec;
export const moved = (m: Move, v: Vec): Vec => add(turned(m, v), m[3]);
/** Axes along `a`, then as near `b` as can be, then square to both. */
const frame = (a: Vec, b: Vec): Turn => { const x = unit(a), y = unit(add(b, x, -dot(b, x))); return [x, y, cross(x, y)]; };
/** The turn that takes one set of axes to another. */
const between = (from: Turn, to: Turn): Turn => [0, 1, 2].map((k) => [0, 1, 2].map((i) => to[0][i] * from[0][k] + to[1][i] * from[1][k] + to[2][i] * from[2][k])) as Turn;
const spin = (axis: Vec, a: number): Turn => { const u = unit(axis), c = Math.cos(a), s = Math.sin(a); return ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vec[]).map((e) => add(add([e[0] * c, e[1] * c, e[2] * c], cross(u, e), s), u, dot(u, e) * (1 - c))) as Turn; };
const after = (a: Turn | Move, b: Turn): Turn => [turned(a, b[0]), turned(a, b[1]), turned(a, b[2])];
/** Half the thickness of a cue this far along it, 0 at the tip. */
const cueThick = (k: number) => mix(0.0068, 0.0150, clamp(k));

/** What someone holds: from one end to the other. */
export interface Held { kind: "cue" | "glass" | "dart"; a: Vec; b: Vec }

export class Figure {
  private index = new Map<string, number>(); private order: number[] = [];
  private leg: number; private thigh: number; private shin: number; private upper: number; private fore: number; private palm: number; private ankle: number; private lips: Vec;
  constructor(readonly bones: Bone[]) {
    bones.forEach((b, i) => this.index.set(b.name, i));
    const deep = (i: number): number => (bones[i].parent < 0 ? 0 : 1 + deep(bones[i].parent)); this.order = bones.map((_, i) => i).sort((a, b) => deep(a) - deep(b));
    const far = (a: string, b: string) => size(sub(this.rest(a), this.rest(b)));
    this.leg = this.rest("L Thigh")[2]; this.thigh = far("L Thigh", "L Calf"); this.shin = far("L Calf", "L Foot"); this.ankle = this.rest("L Foot")[2];
    this.upper = far("L UpperArm", "L Forearm"); this.fore = far("L Forearm", "L Hand"); this.palm = far("L Hand", "L Finger2") * 0.72;
    const eyes = add(this.rest("LEye"), sub(this.rest("REye"), this.rest("LEye")), 0.5); this.lips = add(eyes, [0.030, 0, -0.068]);
  }
  rest(name: string): Vec { const i = this.index.get(name); if (i === undefined) throw new Error("no bone " + name); return this.bones[i].at; }

  /** Where every bone goes, for points given as they are at rest; and what is in the right hand. */
  pose({ pose: p, blink, seed, face: q }: Person): { moves: Move[]; held: Held | null; at: (name: string) => Vec } {
    const set = new Map<number, Turn>(), pins = new Map<number, Vec>(), moves: Move[] = new Array(this.bones.length), k = this.leg / 0.93;
    const put = (name: string, t: Turn, to?: Vec) => { const i = this.index.get(name); if (i === undefined) return; const from = this.bones[i].at, at = to ?? moved(moves[this.bones[i].parent], from); moves[i] = [...t, sub(at, turned(t, from))]; set.set(i, t); if (to) pins.set(i, to); };
    const move = (name: string) => moves[this.index.get(name)!], where = (name: string) => { const i = this.index.get(name)!; return moved(moves[i] ?? moves[this.bones[i].parent], this.bones[i].at); };
    const { f, s, hip } = trunk(p, k), up: Vec = [0, 0, 1];
    // The back bends and turns a bone at a time.
    const lean = add([f[0] * Math.cos(p.tilt), f[1] * Math.cos(p.tilt), 0], s, Math.sin(p.tilt));
    const back = (bend: number, twist: number): Turn => {
      const b = p.bend * bend, w = p.twist * twist, u: Vec = [lean[0] * Math.sin(b), lean[1] * Math.sin(b), Math.cos(b)], flat = unit(add(s, u, -dot(s, u))), n = cross(flat, u);
      const r = unit(add([flat[0] * Math.cos(w), flat[1] * Math.cos(w), flat[2] * Math.cos(w)], n, -Math.sin(w))); return [cross(r, u), r, u];
    };
    const hips = add(this.rest("L Thigh"), sub(this.rest("R Thigh"), this.rest("L Thigh")), 0.5), seat = back(0.80, 0.30), root = this.rest("Pelvis");
    put("Pelvis", seat, add(hip, turned(seat, sub(root, hips))));
    put("Spine", back(0.95, 0.60)); put("Spine1", back(1.05, 0.90)); put("Spine2", back(1.12, 1.08));

    // The head looks where it is told; the neck goes half way.
    const look = unit([p.look[0], p.look[1], p.look[2] + 0.16 * (p.sip ?? 0)]), side = unit(cross(up, look)), chest = move("Spine2");
    const face: Turn = [look, side, cross(look, side)], half = frame(add(chest[2], face[2], 0.9), add(chest[1], face[1], 0.9)); put("Neck", [cross(half[1], half[0]), half[1], half[0]]); put("Head", face);
    // The face, by small shifts of the bones under its skin (ahead, outwards and up, in millimetres); the lids turn about the eyes.
    const STRONG = 1.8 / 1000;                                // more than life, to be seen from across a table
    const { squint = 0, wink = 0, frown = 0, raise = 0, smile = 0, grim = 0, open = 0, purse = 0 } = q ?? {};
    const pull = (name: string, ahead: number, out: number, rise: number, turn: Turn = face, hub: Vec | null = null) => {
      const i = this.index.get(name); if (i === undefined) return; const b = this.bones[i], own = moves[b.parent], r = name[0] === "L" ? -1 : 1, from = hub ?? b.at, to = moved(own, add(from, [ahead * STRONG, r * out * STRONG, rise * STRONG]));
      moves[i] = [...turn, sub(to, turned(turn, from))];
    };
    const jaw = after(face, spin([0, 1, 0], 0.16 * open)); pull("MJaw", 0, 0, 0, jaw);
    pull("MBottomLip", 2.5 * purse, 0, 1.2 * purse + 1.0 * grim, jaw); pull("MUpperLip", 2.5 * purse, 0, 0.8 * smile - 1.0 * grim); 
    for (const s of ["L", "R"]) {
      const shut = clamp(Math.max(blink ?? 0, s === "L" ? wink : 0)), eye = this.rest(s + "Eye"), top = Math.max(shut, 0.72 * squint) - 0.25 * raise * (1 - shut), low = Math.max(0.35 * shut, 0.75 * squint, 0.40 * smile);
      pull(s + "EyeBlinkTop", 0, 0, 0, after(face, spin([0, 1, 0], 0.62 * top)), eye); pull(s + "EyeBlinkBottom", 0, 0, 0, after(face, spin([0, 1, 0], -0.40 * low)), eye);
      const winked = s === "L" ? wink : 0; pull(s + "InnerEyebrow", 0, -2.2 * frown, 4.5 * raise - 4.0 * frown - 1.2 * squint + 1.5 * grim); pull(s + "OuterEyebrow", 0, 0, 4.0 * raise - 1.5 * frown - 1.8 * squint - 1.0 * winked);
      pull(s + "Cheek", 1.2 * smile, 1.0 * smile, 3.0 * squint + 3.5 * smile + 2.0 * winked);
      pull(s + "MouthCorner", 1.0 * purse - 2.0 * smile, 4.0 * smile - 3.5 * purse + 1.0 * grim, 4.5 * smile - 3.5 * grim - 1.5 * open); pull(s + "Upperlip", 2.0 * purse, 1.2 * smile - 1.2 * purse, 1.2 * smile - 0.8 * grim); pull(s + "MouthBottom", 1.5 * purse, 1.2 * smile - 1.2 * purse, 0.8 * smile, jaw);
    }
    pull("MMiddleEyebrow", 0, 0, 2.5 * raise - 3.0 * frown);
    const glance = p.flat > 0.5 ? 0 : 0.10 * Math.sin((seed ?? 0) * 3.1); for (const e of ["LEye", "REye"]) put(e, after(face, spin([0, 0, 1], glance)));

    let held: Held | null = null;
    for (const right of [false, true]) {
      const S = right ? "R " : "L ", r = right ? 1 : -1, i = Number(right), across = chest[1], want = p.hands[i];
      // The shoulder follows a raised arm a little.
      const c0 = this.rest(S + "Clavicle"), a0 = this.rest(S + "UpperArm"), collar = turned(chest, sub(a0, c0)), reach = unit(sub(want, moved(chest, a0)));
      const bar = add(unit(collar), add(reach, chest[2], 0.75), 0.17); put(S + "Clavicle", after(between(frame(collar, chest[0]), frame(bar, chest[0])), [chest[0], chest[1], chest[2]]), moved(chest, c0));
      const shoulder = moved(move(S + "Clavicle"), a0), e0 = this.rest(S + "Forearm"), w0 = this.rest(S + "Hand");
      // What the hand is closed round, and which way that points, the thumb's end first.
      const flat = !right && p.flat > 0.5; let grip: Vec | null = null, r_ = 0, at = want;
      if (right && p.hold === "cue") { grip = unit(sub(p.cue[0], p.cue[1])); const d = dot(sub(at, p.cue[0]), grip); at = add(p.cue[0], grip, d); r_ = cueThick(-d / PHYS.CUE); }
      else if (right && p.hold === "dart") { grip = [-f[0], -f[1], 0]; r_ = 0.006; const near = clamp((at[2] - FLOOR - 1.2) / 0.35); at = add(add(at, up, 0.085 * near), s, 0.05 * near); }      // beside the eye
      else if (right && p.hold === "glass") {
        const sip = p.sip ?? 0, a = 1.05 * sip, away = unit([-look[0], -look[1], 0]); grip = [away[0] * Math.sin(a), away[1] * Math.sin(a), Math.cos(a)]; r_ = GLASS.r;
        const edge: Vec = [away[0] * Math.cos(a), away[1] * Math.cos(a), -Math.sin(a)], mouth = moved(move("Head"), this.lips), to = add(add(mouth, grip, -GLASS.top), edge, -GLASS.r); at = add(at, sub(to, at), sip);
      }
      const way = right ? p.elbow : add(add([0, 0, -1], across, -0.55), f, -0.45), one = this.upper, two = this.fore, along = !right && p.hold === "cue" ? unit(sub(p.cue[0], p.cue[1])) : null;
      let arm = joint(shoulder, at, one, two, way), F: Vec = f, P: Vec = up, T: Vec = up, wrist = at, lies = false;
      for (let n = 0; n < 6; n++) {                                       // the hand turns with the arm, and the arm goes to where the hand must be
        const d = unit(sub(arm[1], arm[0])); let out: Vec = [0, 0, 0];
        if (flat) { P = [0, 0, -1]; const h = along ?? d, w = along ? Math.max(0.35, Math.min(0.75, (along[0] * d[1] - along[1] * d[0]) / Math.max(0.2, along[0] * d[0] + along[1] * d[1]))) : 0;      // in line with the forearm, and the wrist clear of the cue
          F = unit([h[0] - h[1] * w, h[1] + h[0] * w, 0]); T = cross(P, F).map((v) => v * r) as Vec; lies = true; }
        else if (grip) { T = grip; F = unit(add(d, T, -dot(d, T))); P = cross(F, T).map((v) => v * r) as Vec; out = add([P[0] * (r_ + 0.017), P[1] * (r_ + 0.017), P[2] * (r_ + 0.017)], F, 0.016); }
        else { F = d; const q: Vec = [-r * across[0], -r * across[1], -r * across[2]]; P = unit(add(q, F, -dot(q, F))); T = cross(P, F).map((v) => v * r) as Vec; }
        wrist = add(sub(at, out), F, -this.palm); if (lies) wrist = add(wrist, up, 0.022); arm = joint(shoulder, wrist, one, two, way);
        if (n === 5 && right && p.hold !== "none" && p.hold !== "cue") at = add(add(arm[1], F, this.palm), out);       // it stays in the hand, even out of reach
      }
      const f1 = this.rest(S + "Finger1"), f2 = this.rest(S + "Finger2"), f4 = this.rest(S + "Finger4"), F0 = unit(sub(f2, w0)), H0 = frame(F0, sub(f1, f4)), H1 = frame(F, T);
      const u0 = unit(sub(e0, a0)), v0 = unit(sub(w0, e0)), hinge0 = unit(cross(u0, [1, 0, 0])), u1 = unit(sub(arm[0], shoulder)), v1 = unit(sub(arm[1], arm[0])), hinge = unit(cross(u1, v1)), palm = between(H0, H1);
      put(S + "UpperArm", between(frame(u0, hinge0), frame(u1, hinge)), shoulder);
      // Between elbow and wrist the forearm rolls half as far as the hand does.
      let roll = turned(palm, hinge0); roll = unit(add(roll, v1, -dot(roll, v1))); const mid = add(hinge, roll, 0.8);
      put(S + "Forearm", between(frame(v0, hinge0), frame(v1, size(mid) > 0.3 ? mid : hinge)), arm[0]); put(S + "Hand", palm, arm[1]);

      const P0 = cross(F0, H0[1]).map((v) => v * r) as Vec, curl = cross(F0, P0), bend = (name: string, axis: Vec, a: number) => { const b = this.index.get(name)!; put(name, after(move(this.bones[b].name === name ? this.bones[this.bones[b].parent].name : name), spin(axis, a))); };
      const round = r_ + 0.010;
      for (let d = 1; d < 5; d++) {
        const base = S + "Finger" + d, l1 = size(sub(this.rest(base + "1"), this.rest(base))), l2 = size(sub(this.rest(base + "2"), this.rest(base + "1")));
        let a = 0.22 + 0.05 * d, b = 0.38, c = 0.22;                    // hanging loose
        if (grip) { const g = 2 * Math.atan(l1 / 2 / round), h = 2 * Math.atan(l2 / 2 / round); a = clamp(g * 0.78, 0.35, 1.35); b = clamp((g + h) * 0.52, 0.5, 1.75); c = clamp(h * 0.72, 0.3, 1.2); if (p.hold === "dart" && d > 2) { a = 0.55; b = 0.9; c = 0.5; } }
        if (lies) { a = along ? 0.10 : 0.02; b = along ? 0.30 : 0.10; c = 0.10; }
        const away = lies ? (2.4 - d) * 0.075 : 0; if (away) put(base, after(after(move(S + "Hand"), spin(P0, -r * away)), spin(curl, a))); else bend(base, curl, a);
        bend(base + "1", curl, b); bend(base + "2", curl, c);
      }
      // The thumb goes round the other way: over the cue, or up the side of the glass; under a bridge it stands beside the first finger.
      const wide = clamp((r_ - 0.012) / 0.022), of = (a: Vec, b: Vec): Vec => [mix(a[0], b[0], wide), mix(a[1], b[1], wide), mix(a[2], b[2], wide)];
      const ways: Vec[] | null = grip ? [of([0.50, 0.42, 0.75], [0.50, 0.10, 0.85]), of([0.16, 0.86, 0.48], [0.25, 0.42, 0.87]), of([-0.05, 0.98, -0.18], [0.10, 0.85, 0.50])] : lies ? [[0.75, 0.62, -0.05], [0.42, 0.88, -0.22], [0.36, 0.90, -0.25]] : null;
      for (const [n, name] of ["Finger0", "Finger01", "Finger02"].entries()) {
        const parent = move(S + (n ? ["Finger0", "Finger01"][n - 1] : "Hand")); if (!ways) { put(S + name, after(parent, spin(curl, n ? 0.14 : 0.10))); continue; }
        const next = n < 2 ? this.rest(S + ["Finger01", "Finger02"][n]) : add(this.rest(S + "Finger02"), sub(this.rest(S + "Finger02"), this.rest(S + "Finger01"))), now = turned(parent, unit(sub(next, this.rest(S + name))));
        const [a, b, c] = ways[n], to = unit(add(add([T[0] * a, T[1] * a, T[2] * a], F, b), P, c)), axis = cross(now, to); put(S + name, size(axis) < 1e-4 ? [parent[0], parent[1], parent[2]] : after(spin(axis, Math.atan2(size(axis), dot(now, to))), [parent[0], parent[1], parent[2]]));
      }
      if (right && p.hold !== "none" && grip && !p.drawn) held = p.hold === "cue" ? { kind: "cue", a: p.cue[0], b: p.cue[1] } : p.hold === "glass" ? { kind: "glass", a: add(at, grip, -GLASS.foot), b: add(at, grip, GLASS.top) } : { kind: "dart", a: add(at, grip, -0.10), b: add(at, grip, 0.05) };
    }

    for (const right of [false, true]) {
      const S = right ? "R " : "L ", i = Number(right), h0 = this.rest(S + "Thigh"), k0 = this.rest(S + "Calf"), a0 = this.rest(S + "Foot"), top = moved(move("Pelvis"), h0), foot = p.feet[i], lift = foot[2] - FLOOR - 0.075;
      const way = add(f, s, (right ? 1 : -1) * 0.12), leg = joint(top, [foot[0], foot[1], foot[2] - 0.075 + this.ankle], this.thigh, this.shin, way);
      const u0 = unit(sub(k0, h0)), v0 = unit(sub(a0, k0)), n0 = unit(cross(u0, [-1, 0, 0])), u1 = unit(sub(leg[0], top)), v1 = unit(sub(leg[1], leg[0])), n1 = unit(cross(u1, v1));
      put(S + "Thigh", between(frame(u0, n0), frame(u1, n1)), top); put(S + "Calf", between(frame(v0, n0), frame(v1, n1)), leg[0]);
      const toe0 = sub(this.rest(S + "Toe0"), a0), out = unit(add(f, s, (right ? 1 : -1) * 0.12)), trail = dot(sub(foot, hip), f), a = lift < 0.2 ? clamp(lift * 5, 0, 0.6) * (trail < 0.02 ? 1 : -0.6) : 0;
      put(S + "Foot", between(frame([toe0[0], toe0[1], 0], up), frame([out[0] * Math.cos(a), out[1] * Math.cos(a), -Math.sin(a)], [out[0] * Math.sin(a), out[1] * Math.sin(a), Math.cos(a)])), leg[1]);
    }
    for (const i of this.order) if (!moves[i]) moves[i] = this.bones[i].parent < 0 ? moves[this.index.get("Pelvis")!] : moves[this.bones[i].parent];
    return { moves, held, at: where };
  }
}
