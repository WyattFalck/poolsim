/* The view from behind the cue. Everything is traced in game/eye.glsl; this file feeds it and moves the camera. */
import { SETS, type BallSet, type Paint } from "./balls";
import { paintCue, type CueLook } from "./cue";
import { PHYS, POCKETS, type Ball } from "./physics";
import type { GuideLines, Scene } from "./render";
import type { Potted } from "./pockets";
import { TEXELS, fill, type Person } from "./people";
import { Program } from "./program";
import { Figures } from "./figures";
import { Finish, wobble, type Hit } from "./finish";
import { BRIGHT, Scenery, beams } from "./scenery";
import type { TableStyle } from "./tables";
import eyeSource from "./eye.glsl?raw";
import peopleSource from "./people.glsl?raw";

type Vec = [number, number, number];
const { W, H, R } = PHYS, TW = 512, TH = 256;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const unit = (v: Vec): Vec => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** How steeply the cue is held: just enough to clear the cushion behind the ball. */
function slope(x: number, y: number, angle: number): number {
  const bx = -Math.cos(angle), by = -Math.sin(angle);
  const back = Math.min(bx > 0 ? (W - x) / bx : bx < 0 ? -x / bx : 9, by > 0 ? (H - y) / by : by < 0 ? -y / by : 9);
  return Math.max(0.07, Math.min(0.35, 0.034 / (back + 0.05)));
}

/** How people and reflections are lit in each place: about where the walls are, light from all round, and the sun. */
const PLACES: Record<TableStyle, { walls: number[]; air: Vec; sun: Vec }> = {
  blue: { walls: [-3.7, -4.6, 6, 5.4], air: [0.105, 0.066, 0.044], sun: [0, 0, 0] },
  green: { walls: [-2.8, -2.7, 5.0, 3.8], air: [0.085, 0.092, 0.130], sun: [0, 0, 0] },
  ice: { walls: [-70, -70, 72, 71], air: [0.17, 0.22, 0.31], sun: [0.80, 0.46, 0.25] },
};

/** How far the head may move from behind the cue, in metres: half the short side of the table. */
export const REACH = H / 2;
/** How steeply the cue points down for a jump shot, in radians. */
export const JUMP = 40 * Math.PI / 180;
/** Where a cue lies when aimed: its tip, and the direction to the butt. pull: how far it is drawn back, 0 to 1. lift: how far it is raised for a jump shot, 0 to 1. */
export function cueLine(ball: { x: number; y: number }, angle: number, pull: number, side: number, top: number, lift = 0): { tip: Vec; along: Vec } {
  const c = Math.cos(angle), n = Math.sin(angle), up = mix(Math.atan(slope(ball.x, ball.y, angle)), JUMP, lift), along: Vec = [-c * Math.cos(up), -n * Math.cos(up), Math.sin(up)], off = R + 0.008 + pull * 0.28;
  const t = top * R, s = Math.sin(up);                                       // off-centre is across the cue, not straight up
  return { along, tip: [ball.x + along[0] * off - n * side * R + c * s * t, ball.y + along[1] * off + c * side * R + n * s * t, R + t * Math.cos(up) + along[2] * off] };
}

export type Quality = "auto" | "best" | "fast";

export class EyeView {
  readonly canvas = document.createElement("canvas");
  /** Showing the table. */
  on = false; private fresh = true;
  private gl: WebGL2RenderingContext | null = null;
  private main: Program | null = null; private folk: Program | null = null;
  private scenery: Scenery | null = null; private stage: { f: WebGLFramebuffer; color: WebGLTexture; deep: WebGLTexture; w: number; h: number } | null = null; private rows = new Float32Array(TEXELS * 4);
  private figures: Figures | null = null; private depth: { b: WebGLRenderbuffer; w: number; h: number } | null = null;
  /** The modelled people are for computers that can show everything; others keep the traced ones, as does anyone whose body is still loading. */
  get modelled() { return this.detail > 2 && this.scale === 1; }
  private lamps: Partial<Record<TableStyle, number[][]>> = {};
  /** Which table, and so which surroundings. */
  private where: TableStyle = "blue";
  get place() { return this.where; }
  set place(p: TableStyle) { this.where = p; this.scenery?.use(p).catch((e) => console.warn(e)); }
  /** This browser has no 3D graphics. */
  failed = false;
  private stance = { x: 0, y: 0, angle: 0, slope: 0.07 };
  private cam = { eye: [0, 0, 1] as Vec, right: [1, 0, 0] as Vec, up: [0, 1, 0] as Vec, ahead: [0, 0, -1] as Vec, lens: [1, 1], shift: [0, 0] };
  /** Where the head is asked to go: sideways and up, in metres from its usual place. */
  lean = { side: 0, up: 0 };
  private head = { side: 0, up: 0 };
  private end = 0;                             // the end to watch a long shot from: -1, 1 or 0
  private round: number | null = null;         // where you have swung to round the table, as an angle from its middle
  private stood: number | null = null;         // where you stand back to see the whole table, likewise
  private walk = 0;                            // how far we have walked from behind the cue to the place below
  private post = { x: 0, y: 0, z: 1, tx: 0, ty: 0, wide: 0.4 };
  private glide = 0;                           // 0 just after a new shot begins, 1 once the camera is behind it
  private samples = 4; private scale = 1; private slow = 0;
  private finish_: Finish | null = null;
  /** How much the film stage does: 3 everything, 2 no blur in the distance and rougher light in the air, 1 only glow and smooth edges, 0 none of it. */
  detail = 3;
  private fixed = false; private asked: Quality = "auto";
  /** "auto" starts with everything and gives things up on a slow computer; the others stay as they are. */
  set quality(q: Quality) { if (q === this.asked) return; this.asked = q; this.fixed = q !== "auto"; this.detail = q === "fast" ? 1 : 3; this.samples = 4; this.scale = 1; this.slow = 0; this.finish_?.forget(); }
  private pictures: Record<string, TexImageSource | null> = { photo: null };
  private stale = { photo: true, balls: true };
  private cueKey = "";
  private set: BallSet = "black"; private baking: Generator<void, void> | null = null;
  private paint = new Uint8Array(TW * TH * 16 * 4); private finish = new Uint8Array(TW * TH * 16 * 2);

  constructor(private region: number[]) {}

  setPicture(name: "photo", image: TexImageSource) { this.pictures[name] = image; this.stale[name] = true; }

  /** Unroll the balls of this set into flat pictures, a little at a time: see work(). */
  setBalls(set: BallSet) { this.set = set; this.baking = this.bake(); }
  private *bake() {
    const look = SETS[this.set].paint, c: Paint = [0, 0, 0, 0, 0];
    for (let id = 0; id < 16; id++) for (let j = 0; j < TH; j++) {
      const a = (j + 0.5) / TH * Math.PI, z = Math.cos(a), s = Math.sin(a);
      for (let i = 0; i < TW; i++) {
        const t = (i + 0.5) / TW * 2 * Math.PI, o = (id * TH + j) * TW + i;
        look(id, s * Math.cos(t), s * Math.sin(t), z, 2 * Math.PI / TW, c);
        for (let k = 0; k < 3; k++) this.paint[o * 4 + k] = 255 * Math.sqrt(Math.min(1, Math.max(0, c[k])));    // finer steps in the darks
        this.finish[o * 2] = 127.5 * (1 + c[3]); this.finish[o * 2 + 1] = 255 * Math.min(1, c[4]);
      }
      yield;
    }
    this.stale.balls = true;
  }
  work(ms: number) {
    for (const end = performance.now() + ms; this.baking && performance.now() < end; ) if (this.baking.next().done) this.baking = null;
  }

  /** Go behind the cue: at once, or as soon as the graphics are ready. "never" if this browser has no 3D graphics. */
  enter(): "now" | "soon" | "never" {
    this.prepare();
    if (this.failed) return "never";
    this.wanted = !this.ready(this.main) || !!this.scenery && !this.ready(this.scenery);
    if (this.wanted) return this.failed ? "never" : "soon";
    this.work(Infinity); if (!this.on) this.fresh = true; this.on = true;
    return "now";
  }
  /** Asked for, but the graphics are not ready yet. */
  wanted = false;
  /** Start getting the graphics ready, without holding anything up. */
  prepare() {
    if (!this.gl && !this.failed) try { this.setUp(); } catch (e) { this.fail(e); }
  }
  private fail(e: unknown) { console.warn(e); this.failed = true; this.on = this.wanted = false; }
  private ready(p: { ready: boolean } | null): boolean {
    if (!p || this.failed) return false;
    try { return p.ready; } catch (e) { this.fail(e); return false; }
  }

  private setUp() {
    const gl = this.canvas.getContext("webgl2", { antialias: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("no WebGL 2");
    this.canvas.addEventListener("webglcontextlost", () => { this.gl = null; this.fail("graphics lost"); });
    this.folk = new Program(gl, peopleSource, (p) => { gl.uniform1i(p.u("folk"), 5); gl.uniform1i(p.u("deep"), 7); });
    if (gl.getExtension("EXT_color_buffer_float")) { this.scenery = new Scenery(gl); this.finish_ = new Finish(gl); this.scenery.use(this.where).catch((e) => this.fail(e)); }
    this.main = new Program(gl, eyeSource, () => this.setUpView());
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.gl = gl; this.texture(5, gl.NEAREST, gl.CLAMP_TO_EDGE);
  }
  private texture(unit: number, filter: number, wrapS: number) {
    const gl = this.gl!, t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  private setUpView() {
    const gl = this.gl!, sharp = gl.getExtension("EXT_texture_filter_anisotropic");
    ["photo", "", "stick", "paint", "finish"].forEach((name, i) => {
      if (!name) return;
      const kind = i > 2 ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(kind, gl.createTexture()); gl.uniform1i(this.u(name), i);
      gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, i === 2 ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(kind, gl.TEXTURE_WRAP_S, i > 2 ? gl.REPEAT : gl.CLAMP_TO_EDGE); gl.texParameteri(kind, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (sharp && i === 0) gl.texParameterf(kind, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    });
    gl.uniform4fv(this.u("region"), this.region); gl.uniform1i(this.u("world"), 9); gl.uniform1i(this.u("env"), 10);
  }
  private u(name: string) { return this.main!.u(name); }

  /** Where the view is drawn before the opponent is added: its colours, and how far away everything is. */
  private staged(gl: WebGL2RenderingContext, w: number, h: number) {
    if (!this.scenery) return null;                                  // this graphics card cannot keep distances
    if (this.stage) { gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, this.stage.color); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, this.stage.deep); }
    if (!this.stage) {
      const f = gl.createFramebuffer(), color = this.texture(8, gl.NEAREST, gl.CLAMP_TO_EDGE), deep = this.texture(7, gl.NEAREST, gl.CLAMP_TO_EDGE);
      this.stage = { f, color, deep, w: 0, h: 0 };
    }
    const s = this.stage; gl.bindFramebuffer(gl.FRAMEBUFFER, s.f);
    if (s.w !== w || s.h !== h) {
      s.w = w; s.h = h;
      gl.activeTexture(gl.TEXTURE8); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.activeTexture(gl.TEXTURE7); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, w, h, 0, gl.RED, gl.FLOAT, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, s.color, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, s.deep, 0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    }
    return s;
  }
  /** Put the finished view on the canvas, with everyone in it, the furthest first. */
  private present(gl: WebGL2RenderingContext, guest: Person | null, others: Person[], cloth: readonly number[], w: number, h: number, whole: WebGLFramebuffer | null) {
    const f = this.folk!, place = PLACES[this.place], { eye, right, up, ahead, lens } = this.cam;
    if (whole) { gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, whole); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.NONE]); } else { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.stage!.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null); }
    gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, whole);
    if (whole) { gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]); }
    if (!this.ready(f)) return;
    gl.viewport(0, 0, w, h);
    gl.useProgram(f.p); gl.uniform2f(f.u("size"), w, h); gl.uniform2f(f.u("lens"), lens[0], lens[1]); gl.uniform2fv(f.u("shift"), this.cam.shift); gl.uniform1i(f.u("plain"), Number(!!whole));
    for (const [k, v] of Object.entries({ eye, right, up, ahead, cloth, air: place.air, sun: place.sun })) gl.uniform3fv(f.u(k), v);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.SCISSOR_TEST);
    this.target = null;
    if (whole && this.modelled) {
      this.figures ??= new Figures(gl); this.target = whole; const d = this.depth ??= { b: gl.createRenderbuffer(), w: 0, h: 0 }; gl.bindFramebuffer(gl.FRAMEBUFFER, whole); gl.bindRenderbuffer(gl.RENDERBUFFER, d.b);
      if (d.w !== w || d.h !== h) { d.w = w; d.h = h; gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); } gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d.b); gl.viewport(0, 0, w, h); gl.useProgram(f.p);
    }
    const away = (p: Person) => Math.hypot(p.pose.x - eye[0], p.pose.y - eye[1]);
    for (const p of (guest ? [guest, ...others] : [...others]).sort((a, b) => away(b) - away(a))) this.drawPerson(gl, f, p, p === guest, w, h, cloth);
    gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND);
  }
  private target: WebGLFramebuffer | null = null;
  private drawPerson(gl: WebGL2RenderingContext, f: Program, p: Person, host: boolean, w: number, h: number, cloth: readonly number[]) {
    const { eye, ahead, lens } = this.cam; if (dot(ahead, [p.pose.x - eye[0], p.pose.y - eye[1], 0]) < -1.2) return;
    fill(this.rows, 0, p); let x0 = 1, x1 = 0, y0 = 1, y1 = 0;         // the part of the screen they take up
    const seen = (v: ArrayLike<number>, r: number) => { const q = this.project(v[0], v[1], v[2]); if (!q) { x0 = y0 = 0; x1 = y1 = 1; return; } const a = r / Math.max(q.far, 0.1) / lens[0] / 2, b = r / Math.max(q.far, 0.1) / lens[1] / 2; x0 = Math.min(x0, q.x - a); x1 = Math.max(x1, q.x + a); y0 = Math.min(y0, q.y - b); y1 = Math.max(y1, q.y + b); };
    for (let i = 0; i < 16; i++) seen(this.rows.subarray(i * 4, i * 4 + 3), i === 3 ? 0.27 : 0.21);
    if (p.pose.hold === "cue") for (const v of p.pose.cue) seen(v, 0.03);
    if (p.dart) seen(p.dart, 0.2);
    const l = Math.max(0, Math.floor(x0 * w)), m = Math.min(w, Math.ceil(x1 * w)), t = Math.max(0, Math.floor((1 - y1) * h)), b = Math.min(h, Math.ceil((1 - y0) * h));
    if (m <= l || b <= t) return;
    const body = this.rows.subarray(4, 7), off = Math.hypot(body[0] - eye[0], body[1] - eye[1], body[2] - eye[2]);
    const clear = Math.max(0, Math.min(1, (off - 0.75) / 0.5)), lit = BRIGHT[this.place], key = host ? (lit.room + lit.table) / 2 : Math.min(1, lit.room * 1.15), strength = host ? 0.12 + 0.88 * clear : clear; if (!strength) return;
    if (this.target && this.figures!.has(p.outfit.body)) {
      const { air, sun } = PLACES[this.place]; this.figures!.draw(p, p.outfit.body, this.cam, { target: this.target, w, h, cloth, air, sun, host, plain: true, strength, key, frame: this.finish_?.turn ?? 0, box: [l, t, m - l, b - t] }); gl.useProgram(f.p); gl.enable(gl.BLEND); return;
    }
    gl.activeTexture(gl.TEXTURE5); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, TEXELS, 1, 0, gl.RGBA, gl.FLOAT, this.rows);
    gl.uniform1f(f.u("strength"), strength);       // see through them when they stand in your way
    gl.uniform1i(f.u("host"), Number(host)); gl.uniform1f(f.u("key"), key); gl.scissor(l, t, m - l, b - t); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private upload(gl: WebGL2RenderingContext) {
    if (this.stale.photo && this.pictures.photo) {
      this.stale.photo = false; gl.activeTexture(gl.TEXTURE0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.pictures.photo); gl.generateMipmap(gl.TEXTURE_2D);
    }
    if (!this.stale.balls) return;
    this.stale.balls = false;
    gl.activeTexture(gl.TEXTURE3); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, TW, TH, 16, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.paint); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.activeTexture(gl.TEXTURE4); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RG8, TW, TH, 16, 0, gl.RG, gl.UNSIGNED_BYTE, this.finish); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  }
  private useCue(gl: WebGL2RenderingContext, look: CueLook) {
    const key = JSON.stringify(look);
    if (key === this.cueKey) return;
    this.cueKey = key;
    const c = document.createElement("canvas"), x = c.getContext("2d")!;
    c.width = 1024; c.height = 32; x.translate(0, 16); paintCue(x, look, 1024, 16, 16);
    gl.activeTexture(gl.TEXTURE2); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  }

  /** Ask the head to move by this much more, staying within REACH. */
  leanBy(side: number, up: number) {
    const l = this.lean; l.side += side; l.up += up;
    const far = Math.hypot(l.side, l.up);
    if (far > REACH) { l.side *= REACH / far; l.up *= REACH / far; }
  }

  /** Swing round the table by this angle, starting from wherever you are. */
  swing(by: number) { this.round = (this.round ?? Math.atan2((this.cam.eye[1] - H / 2) / 1.95, (this.cam.eye[0] - W / 2) / 2.5)) + by; }

  /**
   * Move the camera. While `follow` is set it stays behind the cue; after the hit it holds still and watches, then glides to the next one.
   * `watch` sends it to stand at the end you shot from, and swing() round the table from there; `back` has you stand up behind the shot to see the whole table.
   */
  move(dt: number, ball: { x: number; y: number }, angle: number, follow: boolean, aspect: number, watch = false, back = false, lift = 0) {
    if (this.wanted) this.enter();
    const s = this.stance, jump = this.fresh, near = jump ? 1 : 1 - Math.exp(-dt * mix(2.5, 14, this.glide * this.glide));
    if (this.on) this.fresh = false;
    this.glide = follow ? Math.min(1, this.glide + dt / 1.1) : 0;
    if (follow) this.round = null;
    this.stood = back ? this.stood ?? Math.atan2((ball.y - Math.sin(angle) * 1.2 - H / 2) / 1.95, (ball.x - Math.cos(angle) * 1.2 - W / 2) / 2.5) : null;
    this.end = watch ? this.end || (Math.cos(s.angle) > 0 ? -1 : 1) : 0;
    const away = watch || back || this.round !== null;
    if (away) {
      const p = this.post, o = this.round ?? this.stood, b = this.end, go = jump || this.walk === 0 ? 1 : 1 - Math.exp(-dt * 3), fit = (t: number) => Math.min(1.1, Math.max(0.42, t / aspect));
      const c = Math.cos(o ?? 0), n = Math.sin(o ?? 0);
      const to = o !== null ? { x: W / 2 + c * 2.5, y: H / 2 + n * 1.95, z: this.round === null ? 1.3 : 1.02, tx: W / 2 + c * 0.25, ty: H / 2 + n * 0.1, wide: fit(0.74 - 0.14 * c * c) } : { x: W / 2 + b * 2.45, y: H / 2, z: 1, tx: W / 2 + b * 0.25, ty: H / 2, wide: fit(0.6) };
      for (const k of ["x", "y", "z", "tx", "ty", "wide"] as const) p[k] = mix(p[k], to[k], this.round === null ? go : Math.max(go, 1 - Math.exp(-dt * 9)));
    }
    this.walk = jump ? Number(away) : Math.max(0, Math.min(1, this.walk + (away ? 1 : -1) * dt / 1.1));
    if (jump && !follow) { s.x = ball.x; s.y = ball.y; s.angle = angle; s.slope = slope(ball.x, ball.y, angle); }
    const soon = 1 - Math.exp(-dt * 12);
    // With the cue raised the head goes beside it, or it would be in the way.
    this.head.side = mix(this.head.side, Math.max(-REACH, Math.min(REACH, this.lean.side + 0.26 * lift)), soon); this.head.up = mix(this.head.up, this.lean.up + 0.16 * lift, soon);
    if (follow) {
      s.x = mix(s.x, ball.x, near); s.y = mix(s.y, ball.y, near); s.angle += wrap(angle - s.angle) * near;
      s.slope = mix(s.slope, slope(ball.x, ball.y, angle), near);
    }
    const c = Math.cos(s.angle), n = Math.sin(s.angle), back_ = 0.95, high = 0.36 + 0.7 * (s.slope - 0.07), look = 0.9;
    // Leaning swings the head round while it keeps looking at the same place; it never goes below the rails.
    const p = this.post, w = this.walk * this.walk * (3 - 2 * this.walk), side = this.head.side * (1 - w), rise = this.head.up * (1 - w);
    const place: Vec = [mix(s.x - c * back_ - n * side, p.x, w), mix(s.y - n * back_ + c * side, p.y, w), mix(Math.max(Math.min(high, 0.15), high + rise), p.z, w)];
    const target: Vec = [mix(s.x + c * look, p.tx, w), mix(s.y + n * look, p.ty, w), 0.075 * (1 - w)], eye = place;
    const ahead = unit([target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]]), right = unit(cross([0, 0, 1], ahead));
    const tan = mix(Math.min(0.8, Math.max(0.384, 0.42 / aspect)), p.wide, w);
    if (jump) this.finish_?.forget();
    this.cam = { eye, right, up: cross(ahead, right), ahead, lens: [tan * aspect, tan], shift: [0, 0] };
  }

  /** Where a point shows, as fractions of the screen, and how far off it is. Null behind the camera. */
  project(x: number, y: number, z: number): { x: number; y: number; far: number } | null {
    const { eye, right, up, ahead, lens } = this.cam, v: Vec = [x - eye[0], y - eye[1], z - eye[2]], far = dot(v, ahead);
    return far < 0.05 ? null : { x: 0.5 + dot(v, right) / far / lens[0] / 2, y: 0.5 - dot(v, up) / far / lens[1] / 2, far };
  }
  /** The place on the cloth under a point on the screen, or far off in that direction above the horizon. */
  ground(fx: number, fy: number) {
    const { eye, right, up, ahead, lens } = this.cam, a = (2 * fx - 1) * lens[0], b = (1 - 2 * fy) * lens[1];
    const d = [0, 1, 2].map((i) => ahead[i] + right[i] * a + up[i] * b), t = d[2] < -0.02 ? -eye[2] / d[2] : 50;
    return { x: eye[0] + d[0] * t, y: eye[1] + d[1] * t };
  }

  /** Draw the scene; the picture is then in `canvas`. */
  /** The shot being played, for the chalk it knocks off. */
  hit: Hit | null = null;
  render(scene: Scene, potted: Potted[], guide: GuideLines | null, cloth: readonly number[], w: number, h: number, dt: number) {
    const gl = this.gl;
    if (!gl || !this.main || !this.ready(this.main)) return;
    // Trade smoothness of edges, then sharpness, for speed on a slow computer.
    if (this.on) this.slow = Math.max(0, this.slow + (dt > 0.024 ? 1 : -1));
    if (this.fixed) this.slow = 0;
    if (this.slow > 25) { this.slow = 0; if (this.detail > 0) this.detail--; else if (this.samples > 1) this.samples >>= 1; else this.scale = Math.max(0.5, this.scale * 0.8); }
    const most = Math.min(1, Math.sqrt((this.detail > 2 ? 3.0e6 : 2.3e6) / (w * h))) * this.scale, cw = Math.round(w * most), ch = Math.round(h * most);
    if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch; }
    const film = this.detail > 0 && this.finish_ && this.scenery && this.ready(this.finish_) && this.ready(this.folk) ? this.finish_ : null, step = wobble(film?.turn ?? 0);
    this.cam.shift = film ? [2 * step[0] / cw * this.cam.lens[0], 2 * step[1] / ch * this.cam.lens[1]] : [0, 0]; const samples = film ? Math.min(2, this.samples) : this.samples;
    const feet = [scene.guest, ...scene.others].flatMap((p) => p ? p.pose.feet.flatMap((v) => [v[0], v[1], v[2] + 0.725, 0]) : []);
    this.upload(gl); this.scenery?.draw(this.cam, cw, ch, scene.time, feet, scene.beads, Math.max(1, this.samples));
    const stage = film ? null : this.staged(gl, cw, ch), first = film?.sheet("stage", cw, ch, [gl.RGBA16F, gl.R32F]);
    if (first) { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, null); gl.bindFramebuffer(gl.FRAMEBUFFER, first.f); }
    gl.useProgram(this.main.p); gl.viewport(0, 0, cw, ch);
    const place = PLACES[this.place]; gl.uniform4fv(this.u("walls"), place.walls);
    gl.uniform3fv(this.u("air"), place.air); gl.uniform3fv(this.u("sun"), place.sun);
    const { eye, right, up, ahead, lens } = this.cam;
    gl.uniform2f(this.u("size"), cw, ch); gl.uniform1i(this.u("samples"), samples); gl.uniform2f(this.u("lens"), lens[0], lens[1]); gl.uniform2fv(this.u("shift"), this.cam.shift); gl.uniform1i(this.u("plain"), Number(!!film)); gl.uniform1f(this.u("key"), this.scenery ? BRIGHT[this.place].table : 1); gl.uniform1i(this.u("icy"), Number(this.place === "ice")); gl.uniform1f(this.u("frame"), film ? film.turn % 64 : 0);
    for (const [k, v] of Object.entries({ eye, right, up, ahead, cloth })) gl.uniform3fv(this.u(k), v);

    const list: { b: Ball; z: number }[] = [...scene.balls.filter((b) => b.on).map((b) => ({ b, z: R + b.z })), ...potted.map((p) => ({ b: p.ball, z: p.z + R }))].slice(0, 17);
    gl.uniform1i(this.u("count"), list.length);
    if (list.length) {
      gl.uniform4fv(this.u("balls"), list.flatMap(({ b, z }) => [b.x, b.y, z, b.id]));
      const open = film ? Math.min(dt, 1 / 60) * 0.6 : 0; gl.uniform3fv(this.u("speed"), list.flatMap(({ b, z }) => b.on && z > 0 ? [b.vx * open, b.vy * open, b.vz * open] : [0, 0, 0]));
      ["axisA", "axisB", "axisC"].forEach((n, i) => gl.uniform3fv(this.u(n), list.flatMap(({ b }) => b.m.slice(i * 3, i * 3 + 3))));
    }
    const cue = scene.cue, ball = scene.balls.find((b) => b.id === 0)!;
    gl.uniform1i(this.u("cueOn"), Number(!!cue));
    if (cue) {
      this.useCue(gl, cue.look);
      const { tip, along } = cueLine(cue.from ?? ball, cue.angle, cue.pull, cue.side, cue.top, cue.lift);
      gl.uniform3fv(this.u("along"), along); gl.uniform3fv(this.u("tip"), tip);
    }
    gl.uniform1i(this.u("lines"), guide?.lines.length ?? 0);
    if (guide?.lines.length) gl.uniform4fv(this.u("line"), guide.lines.flat());
    gl.uniform4f(this.u("ring"), guide?.x ?? 0, guide?.y ?? 0, R, guide ? 1 : 0);
    if (guide) gl.uniform3fv(this.u("ink"), guide.legal ? [1.4, 1.4, 1.4] : [1.2, 0.05, 0.03]);
    gl.uniform4fv(this.u("calls"), POCKETS.flatMap((p, i) => {
      const call = scene.call, chosen = call?.pocket === i;
      return [p.x, p.y, p.r + 0.014, !call || (call.pocket !== null && !chosen) ? 0 : chosen ? 1 : 0.55 + 0.25 * Math.sin(scene.time * 4)];
    }));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (stage) this.present(gl, scene.guest ?? null, scene.others, cloth, cw, ch, null);
    if (film && first) {
      const whole = film.sheet("whole", cw, ch, [gl.RGBA16F, gl.RG16F]); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, first.f); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, first.t[1]);
      this.present(gl, scene.guest ?? null, scene.others, cloth, cw, ch, whole.f); film.show(whole, this.cam, this.place, this.lamps[this.place] ??= beams(this.place), scene.time, this.hit, this.detail);
    }
  }
}
