/* The film stage: takes the traced view, in true brightness and with its distances, and makes the picture you see. See game/finish.glsl. */
import finishSource from "./finish.glsl?raw";
import { MOTE, MOTES } from "./motes";
import { Program } from "./program";
import type { Camera } from "./scenery";
import type { TableStyle } from "./tables";

type Vec = [number, number, number];
/** Where a shot was just hit: the ball, which way, how hard (0 to 1), and how long ago in seconds. */
export interface Hit { x: number; y: number; angle: number; power: number; ago: number }
interface Sheet { f: WebGLFramebuffer; t: WebGLTexture[]; w: number; h: number }
const PASSES = ["AIR", "JOIN", "STEADY", "LENS", "DOWN", "UP", "SHOW"] as const;
type Pass = (typeof PASSES)[number];
/** Picture units: the rest of the program uses 0 to 5 and 7 to 11. */
const UNIT = { view: 12, who: 13, one: 14, two: 15, past: 6, deep: 7 } as const;
const DUST = 700, CHALK = 70, LEVELS = 6;

/** How each place feels: smoke in the air, how shiny the floor is, and how rough. */
const MOOD: Record<TableStyle, { thick: number; gloss: number; rough: number; glow: number }> = {
  blue: { thick: 0.0055, gloss: 0.55, rough: 0.075, glow: 0.075 }, green: { thick: 0.0060, gloss: 0, rough: 0, glow: 0.070 }, ice: { thick: 0.0035, gloss: 0.80, rough: 0.030, glow: 0.060 },
};
const halton = (i: number, b: number) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r; };
/** How far to move picture number n, in pixels: over sixteen pictures this covers a pixel evenly. */
export const wobble = (n: number): [number, number] => [halton(n % 16 + 1, 2) - 0.5, halton(n % 16 + 1, 3) - 0.5];

export class Finish {
  private p: Record<Pass, Program>; private motes: Program;
  private sheets = new Map<string, Sheet>(); private w = 0; private h = 0; private n = 0; private before: Camera | null = null; private corner: WebGLVertexArrayObject;
  constructor(private gl: WebGL2RenderingContext) {
    const set = (p: Program) => { for (const [k, v] of Object.entries(UNIT)) gl.uniform1i(p.u(k), v); };
    this.p = Object.fromEntries(PASSES.map((k) => [k, new Program(gl, `#define ${k}\n${finishSource}`, set)])) as Record<Pass, Program>;
    this.motes = new Program(gl, MOTE, set, MOTES);
    this.corner = gl.createVertexArray(); gl.bindVertexArray(this.corner); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
  }
  get ready(): boolean { return PASSES.map((k) => this.p[k].ready).every(Boolean) && this.motes.ready; }
  /** Which picture this is, and how far to move it. */
  get turn() { return this.n; }
  /** Forget earlier pictures, after a jump to somewhere else. */
  forget() { this.before = null; }

  /** Pictures to draw into, kept from one frame to the next. */
  sheet(name: string, w: number, h: number, kinds: number[] = [this.gl.RGBA16F]): Sheet {
    const gl = this.gl, old = this.sheets.get(name); if (old && old.w === w && old.h === h) return old;
    if (old) { old.t.forEach((t) => gl.deleteTexture(t)); gl.deleteFramebuffer(old.f); }
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.activeTexture(gl.TEXTURE0 + UNIT.two);
    const t = kinds.map((kind, i) => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, kind, w, h);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, kind === gl.R32F ? gl.NEAREST : gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0); return t;
    });
    gl.drawBuffers(kinds.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); const s = { f, t, w, h }; this.sheets.set(name, s); return s;
  }
  private bind(unit: number, t: WebGLTexture | null) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); }
  private pass(k: Pass, to: Sheet | null, from: Partial<Record<"view" | "one" | "two" | "past", WebGLTexture>>, more: Record<string, number> = {}) {
    const gl = this.gl, p = this.p[k], w = to?.w ?? this.w, h = to?.h ?? this.h; gl.bindFramebuffer(gl.FRAMEBUFFER, to?.f ?? null); gl.viewport(0, 0, w, h); gl.useProgram(p.p);
    for (const u of ["view", "one", "two", "past"] as const) this.bind(UNIT[u], from[u] ?? null);
    gl.uniform2f(p.u("size"), w, h); gl.uniform2f(p.u("full"), this.w, this.h); for (const [n, v] of Object.entries(more)) gl.uniform1f(p.u(n), v); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  private camera(p: Program, c: Camera, time: number) {
    const gl = this.gl; gl.useProgram(p.p); for (const k of ["eye", "right", "up", "ahead"] as const) gl.uniform3fv(p.u(k), c[k]); gl.uniform2f(p.u("lens"), c.lens[0], c.lens[1]); gl.uniform2fv(p.u("shift"), c.shift ?? [0, 0]);
    gl.uniform1f(p.u("time"), time); gl.uniform1f(p.u("frame"), this.n);
  }

  /** Make the picture from `whole` (its colours, and how far off the people in it are) and put it on the canvas. rich: 1 glow and smooth edges, 2 light in the air and mirrors, 3 everything. */
  show(whole: Sheet, c: Camera, place: TableStyle, lamps: number[][], time: number, hit: Hit | null, rich: number) {
    const gl = this.gl, { w, h } = whole, mood = MOOD[place], fresh = !this.before || this.w !== w || this.h !== h; this.w = w; this.h = h; for (const k of PASSES) this.camera(this.p[k], c, time);
    gl.disable(gl.BLEND); this.bind(UNIT.who, whole.t[1]); let now = whole;
    if (rich > 1) {
      const p = this.p.AIR, half = this.sheet("air", Math.ceil(w / 2), Math.ceil(h / 2), [gl.RGBA16F, gl.RGBA16F]), steps = rich > 2 ? 18 : 9; gl.useProgram(p.p);
      const near = lamps.slice(0, 24); gl.uniform1i(p.u("steps"), steps); gl.uniform1i(p.u("beams"), near.length); gl.uniform4fv(p.u("beam"), near.flatMap((l) => l.slice(0, 4))); gl.uniform3fv(p.u("hue"), near.flatMap((l) => l.slice(4, 7))); gl.uniform4fv(p.u("aim"), near.flatMap((l) => l.slice(7, 11)));
      this.pass("AIR", half, { view: whole.t[0] }, { thick: mood.thick, gloss: mood.gloss, rough: mood.rough });
      const join = this.sheet("join", w, h); this.pass("JOIN", join, { view: whole.t[0], one: half.t[0], two: half.t[1] }); this.fly(join, c, place, lamps, time, hit); now = join;
    }
    const a = this.sheet("steady" + this.n % 2, w, h), b = this.sheet("steady" + (this.n + 1) % 2, w, h), s = this.p.STEADY, was = this.before ?? c; gl.useProgram(s.p);
    for (const k of ["eye", "right", "up", "ahead"] as const) gl.uniform3fv(s.u(k + "0"), was[k]); gl.uniform2f(s.u("lens0"), was.lens[0], was.lens[1]);
    this.pass("STEADY", a, { view: now.t[0], past: b.t[0] }, { fresh: Number(fresh) }); now = a;
    // The steadied picture is where the camera truly points.
    for (const k of ["LENS"] as const) { gl.useProgram(this.p[k].p); gl.uniform2f(this.p[k].u("shift"), 0, 0); }
    if (rich > 2) { const l = this.sheet("lens", w, h), far = Math.hypot(c.eye[0] - 1.12, c.eye[1] - 0.56) + 1.9; this.pass("LENS", l, { view: now.t[0] }, { sharp: far, most: h * 0.0055 }); now = l; }
    const glow: Sheet[] = []; for (let i = 0, gw = w >> 1, gh = h >> 1; i < LEVELS && gw > 4 && gh > 4; i++, gw >>= 1, gh >>= 1) { const g = this.sheet("glow" + i, gw, gh); this.pass("DOWN", g, { view: (glow[i - 1] ?? now).t[0] }, { first: Number(i === 0) }); glow.push(g); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = glow.length - 2; i >= 0; i--) this.pass("UP", glow[i], { view: glow[i + 1].t[0] }, { share: 0.9 }); gl.disable(gl.BLEND);
    this.pass("SHOW", null, { view: now.t[0], one: glow[0].t[0] }, { glow: mood.glow, crisp: 0.45 });
    this.before = { ...c, eye: [...c.eye] as Vec, right: [...c.right] as Vec, up: [...c.up] as Vec, ahead: [...c.ahead] as Vec, lens: [...c.lens] }; this.n++;
  }
  /** Dust, snow and chalk. */
  private fly(to: Sheet, c: Camera, place: TableStyle, lamps: number[][], time: number, hit: Hit | null) {
    const gl = this.gl, p = this.motes; gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); this.camera(p, c, time); gl.uniform2f(p.u("full"), this.w, this.h);
    const dust = place === "ice" ? DUST * 2 : place === "blue" ? DUST : DUST >> 1; gl.uniform1i(p.u("snow"), Number(place === "ice")); gl.uniform1i(p.u("dust"), dust);
    const l = lamps.slice(0, 9); gl.uniform4fv(p.u("lamp"), [...l.flatMap((v) => v.slice(0, 4)), ...new Array(36 - l.length * 4).fill(0)]);
    const on = hit !== null && hit.ago < 1.6; gl.uniform4f(p.u("hit"), hit?.x ?? 0, hit?.y ?? 0, 0.030, hit?.power ?? 0); gl.uniform4f(p.u("blow"), Math.cos(hit?.angle ?? 0), Math.sin(hit?.angle ?? 0), 0, on ? hit!.ago : -1);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(this.corner); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, dust + (on ? CHALK : 0)); gl.bindVertexArray(null); gl.disable(gl.BLEND);
  }
}
