/* Canvas drawing, camera straight above the table. */

import { paintCue, type CueLook } from "./cue";
import { SETS, resetDecals, type BallSet, type Paint } from "./balls";
import { CUSHIONS, PHYS, POCKETS, World, type Ball } from "./physics";
import type { Person } from "./people";
import type { Bead } from "./scenery";
import { EyeView } from "./eye";
import { holeRadius, paintNet } from "./net";
import { PocketPiles, type Potted } from "./pockets";
import { TABLES, type TableStyle } from "./tables";

const PICTURES = import.meta.glob<string>("./assets/tables/*.jpg", { eager: true, query: "?url", import: "default" });

type RGB = [number, number, number];
type Context = CanvasRenderingContext2D;
interface Pixel { o: number; x: number; y: number; z: number; alpha: number; mirror: number }
interface Disc { size: number; px: Pixel[] }
interface Sprite { ctx: Context; m: number[]; r: number; x: number; y: number }
export interface Guide { x: number; y: number; ball: Ball | null; angle: number; from: { x: number; y: number }; legal: boolean; longer?: number }      // longer: how many times the lines past the ball have grown
export interface Scene {
  guest?: Person | null;                   // the opponent
  others: Person[]; darts: [number, number, number][]; leaning: [[number, number, number], [number, number, number]] | null; beads: Bead[];         // everyone else, and the balls on the other tables
  balls: Ball[]; cue: { angle: number; pull: number; look: CueLook; side: number; top: number; lift?: number; from?: { x: number; y: number } } | null; guide: Guide | null; hand: boolean; time: number;
  call: { pocket: number | null } | null;      // set while a pocket has to be called
  numbers: number;                             // how strongly each ball's number floats over it, 0 to 1
}
/** The aiming lines, ready to draw, and the outline of the cue ball where it will hit. */
export interface GuideLines { lines: [number, number, number, number][]; x: number; y: number; legal: boolean }

/* The rendered table picture: metres left of and above the cloth, then size. Must match art/render.ts. */
const TABLE_IMAGE = { x: -0.88, y: -0.74, w: PHYS.W + 1.76, h: PHYS.H + 1.48 };

/* The three lamps in that picture, so the balls are lit from the same places. */
const LAMPS = [0.18, 0.5, 0.82].map(k => ({ x: PHYS.W * k, y: PHYS.H / 2 }));
const LAMP_Z = 0.98, LAMP_R = 0.13, WARM: RGB = [1, 0.8, 0.55];
let CLOTH = TABLES.blue.cloth;                 // what the balls reflect

/** Light reaching a ball from each lamp: direction and strength. */
function lampsFrom(x: number, y: number) {
  return LAMPS.map(l => {
    const dx = l.x - x, dy = l.y - y, dz = LAMP_Z - PHYS.R, d = Math.hypot(dx, dy, dz);
    return { x: dx / d, y: dy / d, z: dz / d, power: 0.507 * (dz / d) / (d * d) };
  });
}

/* The same film curve the pictures were finished with. */
const TONE = Uint8ClampedArray.from({ length: 4096 }, (_, i) => {
  const x = i / 4096 * 8;
  return 255 * Math.pow(Math.min(1, x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14)), 1 / 2.2);
});
const film = (v: number) => TONE[Math.min(4095, v * 1024) | 0];

const context = (options?: CanvasRenderingContext2DSettings) => document.createElement("canvas").getContext("2d", options)!;

/* Balls are drawn per pixel from their real orientation and place under the
 * lamps, so numbers roll and reflections slide as the physics says. */
export const BallPainter = (() => {
  let current: BallSet = "black";
  const maps = new Map<number, Disc>();
  function disc(r: number): Disc {             // surface normal of every pixel at this radius
    const key = Math.round(r * 4), known = maps.get(key);
    if (known) return known;
    const size = Math.ceil(r * 2) + 2, px: Pixel[] = [];
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      let x = (i + 0.5 - size / 2) / r, y = (j + 0.5 - size / 2) / r;
      const d = Math.hypot(x, y), alpha = Math.min(1, Math.max(0, (1 - d) * r + 0.5));
      if (!alpha) continue;
      if (d > 0.995) { x *= 0.995 / d; y *= 0.995 / d; }
      const z = Math.sqrt(1 - x * x - y * y);
      px.push({ o: (j * size + i) * 4, x, y, z, alpha: alpha * 255, mirror: 0.05 + 0.95 * Math.pow(1 - z, 5) });
    }
    const m = { size, px }; maps.set(key, m); return m;
  }
  const sat = (t: number) => t < 0 ? 0 : t > 1 ? 1 : t;

  function paint(ctx: Context, id: number, m: number[], r: number, bx: number, by: number, set = current, gloss = 1) {
    const { size, px } = disc(r), img = ctx.createImageData(size, size), D = img.data, lamps = lampsFrom(bx, by), look = SETS[set].paint, c: Paint = [0, 0, 0, 0, 0];
    const onCloth = lamps.reduce((s, l) => s + l.power * l.z, 0.06), soft = Math.max(0.018, 0.9 / r * 0.5);
    for (const p of px) {
      const lx = m[0] * p.x + m[1] * p.y + m[2] * p.z, ly = m[3] * p.x + m[4] * p.y + m[5] * p.z, lz = m[6] * p.x + m[7] * p.y + m[8] * p.z;
      look(id, lx, ly, lz, 1 / r, c);
      const [cr, cg, cb, metal, selfLit] = c, shiny = Math.max(0, metal);
      // Matt part: lamps from above, a little room light, blue light off the cloth near the rim.
      let lit = 0.035 + 0.03 * p.z;
      for (const l of lamps) lit += l.power * Math.max(0, p.x * l.x + p.y * l.y + p.z * l.z);
      lit *= 0.30 + 0.70 * p.z;                  // the table hides the room from the sides
      const under = 0.6 * (1 - p.z) * onCloth;
      let R = cr * (lit * WARM[0] + under * CLOTH[0]), Gr = cg * (lit * WARM[1] + under * CLOTH[1]), B = cb * (lit * WARM[2] + under * CLOTH[2]);
      // Polished part: a mirror image of the lamps, or of the cloth towards the rim.
      const rz = 2 * p.z * p.z - 1, mirror = metal < 0 ? p.mirror * (1 + 0.85 * metal) : p.mirror + (0.72 - p.mirror) * shiny;
      // Metal tints what it reflects and has little colour of its own.
      const tr = 1 + (cr - 1) * shiny, tg = 1 + (cg - 1) * shiny, tb = 1 + (cb - 1) * shiny;
      if (shiny) { const k = 1 - 0.65 * shiny; R *= k; Gr *= k; B *= k; }
      if (rz > 0.05) {
        const k = LAMP_Z / rz, hx = bx + 2 * p.z * p.x * k, hy = by + 2 * p.z * p.y * k;
        let glow = 0.02 + 0.45 * shiny * rz * rz;
        for (const l of LAMPS) {
          const d = Math.hypot(hx - l.x, hy - l.y), edge = soft * k * 2;
          glow += 30 * sat((LAMP_R + 0.06 - d) / edge + 0.5) + 3 * Math.exp(-d * d / 0.12);
        }
        const g = glow * mirror * (shiny ? Math.min(1, gloss + 0.6 * shiny) * (1 - 0.8 * shiny) + 0.12 * shiny : gloss);
        R += g * WARM[0] * tr; Gr += g * WARM[1] * tg; B += g * WARM[2] * tb;
      } else {
        const g = mirror * onCloth * (1 - 0.6 * shiny);
        R += g * CLOTH[0] * tr; Gr += g * CLOTH[1] * tg; B += g * CLOTH[2] * tb;
      }
      R += cr * selfLit; Gr += cg * selfLit; B += cb * selfLit;
      D[p.o] = film(R * 1.25); D[p.o + 1] = film(Gr * 1.25); D[p.o + 2] = film(B * 1.25); D[p.o + 3] = p.alpha;
    }
    ctx.canvas.width = ctx.canvas.height = size;
    ctx.putImageData(img, 0, 0);
  }

  const cache: Record<number, Sprite> = {};
  function sprite(b: Ball, r: number, x: number, y: number) {      // repaint only when the ball has moved or turned
    const c = cache[b.id] ||= { ctx: context(), m: [], r: 0, x: 0, y: 0 };
    if (c.r !== r || Math.hypot(c.x - x, c.y - y) > 0.004 || c.m.some((v, i) => Math.abs(v - b.m[i]) > 0.004)) {
      paint(c.ctx, b.id, b.m, r, x, y); Object.assign(c, { m: [...b.m], r, x, y });
    }
    return c.ctx.canvas;
  }
  function icon(id: number, r = 28, set = current) {
    const c = context();
    paint(c, id, [0, 0, 1, 1, 0, 0, 0, 1, 0], r, PHYS.W * 0.4, PHYS.H * 0.62, set, 0.06);         // little glare, so the number reads
    return c.canvas.toDataURL();
  }
  return { sprite, icon, use(set: BallSet) { current = set; for (const k in cache) delete cache[k]; }, reset() { for (const k in cache) delete cache[k]; resetDecals(); } };
})();

export class TableView {
  dpr = 1; s = 1;                              // device pixels per CSS pixel; per metre
  piles = new PocketPiles();
  eye = new EyeView([TABLE_IMAGE.x, TABLE_IMAGE.y, TABLE_IMAGE.w, TABLE_IMAGE.h]);
  private ox = 0; private oy = 0;
  private x: Context;
  private bg = document.createElement("canvas");
  private nets = POCKETS.map(() => ({ ctx: context(), key: "" }));
  private photo = new Image();
  private shadow = context();

  constructor(private c: HTMLCanvasElement) {
    this.x = c.getContext("2d")!;
    const s = this.shadow, g = (s.canvas.width = s.canvas.height = 64, s.createRadialGradient(32, 32, 8, 32, 32, 32));
    g.addColorStop(0, "rgba(0,4,10,1)"); g.addColorStop(0.55, "rgba(0,4,10,.62)"); g.addColorStop(1, "rgba(0,4,10,0)");
    s.fillStyle = g; s.fillRect(0, 0, 64, 64);
  }

  /** Show this table; the old picture stays up until the new one has loaded. */
  useTable(style: TableStyle) {
    const photo = new Image();
    CLOTH = TABLES[style].cloth; this.wanted = photo; this.eye.place = style;
    photo.onload = () => { if (this.wanted === photo) { this.photo = photo; this.drawTable(); this.eye.setPicture("photo", photo); } };
    photo.src = PICTURES[`./assets/tables/${style}.jpg`];
  }
  private wanted: HTMLImageElement | null = null;

  /* Fit the table inside slot, a rect in CSS pixels. */
  resize(slot: DOMRect) {
    const dpr = Math.min(2, window.devicePixelRatio || 1), { W, H } = PHYS, edge = 0.17;
    this.dpr = dpr;
    this.c.width = Math.round(innerWidth * dpr); this.c.height = Math.round(innerHeight * dpr);
    this.s = Math.max(20, Math.min(slot.width / (W + 2 * edge), slot.height / (H + 2 * edge))) * dpr;
    this.ox = (slot.left + slot.width / 2) * dpr - W / 2 * this.s;
    this.oy = (slot.top + slot.height / 2) * dpr - H / 2 * this.s;
    this.bg.width = this.c.width; this.bg.height = this.c.height;
    this.drawTable();
  }
  toTable(e: MouseEvent) { return { x: (e.clientX * this.dpr - this.ox) / this.s, y: (e.clientY * this.dpr - this.oy) / this.s }; }
  /** Which pocket is under the pointer, if any, in either view. */
  pocketAt(e: MouseEvent): number {
    if (!this.eye.on) { const p = this.toTable(e); return POCKETS.findIndex(k => Math.hypot(k.x - p.x, k.y - p.y) < Math.max(k.r * 1.5, 26 * this.dpr / this.s)); }
    const all = POCKETS.map((k, i) => { const s = this.eye.project(k.x, k.y, 0.02); return { i, d: s ? Math.hypot(s.x * innerWidth - e.clientX, s.y * innerHeight - e.clientY) : Infinity }; });
    const best = all.reduce((a, b) => b.d < a.d ? b : a);
    return best.d < 48 ? best.i : -1;
  }
  private metres(x: Context) { x.setTransform(this.s, 0, 0, this.s, this.ox, this.oy); }

  /** Cushions sloping down from the rail to the nose: plain cloth from beside them, shaded across. Matches game/eye.glsl. */
  private drawCushions(x: Context) {
    const { W, H, RAIL } = PHYS, t = TABLE_IMAGE, s = this.s;
    for (const q of CUSHIONS) {
      const at = ([a, b]: [number, number]): [number, number] => [this.ox + a * s, this.oy + b * s], [ax, ay] = q[1], [bx] = q[2], long = ax !== bx;
      const ux = long ? 0 : ax > W / 2 ? 1 : -1, uy = long ? (ay > H / 2 ? 1 : -1) : 0;            // from nose to rail
      x.save(); x.beginPath(); q.forEach((p, i) => i ? x.lineTo(...at(p)) : x.moveTo(...at(p))); x.closePath(); x.clip();
      const dx = long ? (Math.min(ax, bx) < W / 2 ? 0.58 : 0) : -ux * 0.1, dy = -uy * 0.1;       // clear of the string line
      x.drawImage(this.photo, this.ox + (t.x - dx) * s, this.oy + (t.y - dy) * s, t.w * s, t.h * s);
      const n = at(q[1]), g = x.createLinearGradient(n[0] + ux * RAIL * s, n[1] + uy * RAIL * s, n[0], n[1]);
      for (const [k, c] of [[0, "0,0,0,.68"], [0.1, "0,0,0,.5"], [0.45, "0,0,0,.27"], [0.78, "0,0,0,.06"], [0.86, "255,255,255,.10"], [0.94, "255,255,255,.17"], [1, "0,0,0,.25"]] as const) g.addColorStop(k, `rgba(${c})`);
      x.fillStyle = g; x.fillRect(this.ox - s, this.oy - s, (W + 2) * s, (H + 2) * s);
      x.strokeStyle = "rgba(0,0,0,.45)"; x.lineWidth = 0.007 * s;                                  // the cut ends turn away from the light
      for (const [a, b] of [[0, 1], [2, 3]]) { x.beginPath(); x.moveTo(...at(q[a])); x.lineTo(...at(q[b])); x.stroke(); }
      x.restore();
    }
  }

  private drawTable() {
    const x = this.bg.getContext("2d")!, t = TABLE_IMAGE, w = this.bg.width, h = this.bg.height, dark = "#070403";
    x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = dark; x.fillRect(0, 0, w, h);
    if (!this.photo.complete || !this.photo.naturalWidth) return;
    const left = this.ox + t.x * this.s, top = this.oy + t.y * this.s, tw = t.w * this.s, th = t.h * this.s;
    x.imageSmoothingQuality = "high"; x.drawImage(this.photo, left, top, tw, th);
    this.drawCushions(x);
    const fade = (x0: number, y0: number, x1: number, y1: number, bx: number, by: number, bw: number, bh: number) => {
      const g = x.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, dark); g.addColorStop(1, "rgba(7,4,3,0)"); x.fillStyle = g; x.fillRect(bx, by, bw, bh);
    };
    const e = 0.55 * this.s;                                   // the floor falls away into the dark
    fade(left, 0, left + e, 0, left - 1, 0, e, h); fade(left + tw, 0, left + tw - e, 0, left + tw - e, 0, e + 1, h);
    fade(0, top, 0, top + e, 0, top - 1, w, e); fade(0, top + th, 0, top + th - e, 0, top + th - e, w, e + 1);
  }

  private drawBall(b: Ball, x = b.x, y = b.y, scale = 1) {
    const c = this.x, px = this.ox + x * this.s, py = this.oy + y * this.s, img = BallPainter.sprite(b, PHYS.R * this.s, x, y);
    const n = img.width * scale;
    c.drawImage(img, px - n / 2, py - n / 2, n, n);
  }

  /** dt: seconds since the last frame. */
  draw(scene: Scene, dt: number) {
    this.balls = scene.balls;
    const x = this.x;
    if (this.eye.failed) return this.drawAbove(scene);                    // no 3D graphics here: the old view is better than none
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1;
    if (!this.eye.on) { x.fillStyle = "#070403"; x.fillRect(0, 0, this.c.width, this.c.height); return; }
    this.eye.render(scene, this.piles.balls, scene.guide && this.guideLines(scene.guide), CLOTH, this.c.width, this.c.height, dt);
    x.imageSmoothingQuality = "high"; x.drawImage(this.eye.canvas, 0, 0, this.c.width, this.c.height);
    const shade = x.createLinearGradient(0, 0, 0, 88 * this.dpr);         // so the names stay readable
    shade.addColorStop(0, "rgba(7,4,3,.92)"); shade.addColorStop(0.55, "rgba(7,4,3,.7)"); shade.addColorStop(1, "rgba(7,4,3,0)");
    x.fillStyle = shade; x.fillRect(0, 0, this.c.width, 120 * this.dpr);
    if (scene.numbers) {
      x.globalAlpha *= scene.numbers;
      const seen = scene.balls.filter(b => b.on && b.id).map(b => ({ b, s: this.eye.project(b.x, b.y, 2 * PHYS.R + b.z) })).sort((a, b) => (b.s?.far ?? 0) - (a.s?.far ?? 0));
      for (const { b, s } of seen) if (s) this.drawNumber(b.id, s.x * this.c.width, s.y * this.c.height, Math.max(8.5, Math.min(15, 15 / s.far)) * this.dpr);
    }
    x.globalAlpha = 1;
    const cue = scene.balls.find(b => b.id === 0)!;
    if (scene.hand && cue.on) {                                            // the cue ball can be moved
      const r = PHYS.R * (1.75 + 0.15 * Math.sin(scene.time * 5)), n = 28;
      x.strokeStyle = "rgba(255,255,255,.9)"; x.lineWidth = 2 * this.dpr;
      for (let i = 0; i < n; i += 2) {
        const [a, b] = [i, i + 1].map(j => this.eye.project(cue.x + r * Math.cos(j * 2 * Math.PI / n), cue.y + r * Math.sin(j * 2 * Math.PI / n), 0));
        if (a && b) { x.beginPath(); x.moveTo(a.x * this.c.width, a.y * this.c.height); x.lineTo(b.x * this.c.width, b.y * this.c.height); x.stroke(); }
      }
    }
    x.globalAlpha = 1;
  }

  /** Is the pointer on the cue ball, in either view? */
  onCueBall(e: MouseEvent, c: { x: number; y: number }): boolean {
    if (!this.eye.on) { const p = this.toTable(e); return Math.hypot(p.x - c.x, p.y - c.y) < Math.max(PHYS.R * 2, 24 * this.dpr / this.s); }
    const s = this.eye.project(c.x, c.y, PHYS.R);
    return !!s && Math.hypot(s.x * innerWidth - e.clientX, s.y * innerHeight - e.clientY) < 44;
  }
  /** The place on the cloth under the pointer, in either view. */
  placeAt(e: MouseEvent) { return this.eye.on ? this.eye.ground(e.clientX / innerWidth, e.clientY / innerHeight) : this.toTable(e); }

  /** A little tag with the ball's number, its point at (px, py) in device pixels. */
  private drawNumber(id: number, px: number, py: number, r: number) {
    const x = this.x, y = py - r * 1.45;
    x.beginPath(); x.arc(px, y, r, Math.PI * 0.72, Math.PI * 0.28); x.lineTo(px, py); x.closePath();
    x.fillStyle = "#fffaf0"; x.strokeStyle = "rgba(0,0,0,.75)"; x.lineWidth = Math.max(1, r * 0.12); x.lineJoin = "round"; x.stroke(); x.fill();
    x.fillStyle = "#17110c"; x.font = `800 ${r * 1.65}px "Barlow Semi Condensed", "Arial Narrow", Arial, sans-serif`;
    x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(String(id), px, y + r * 0.1);
  }

  private drawAbove(scene: Scene) {
    const x = this.x, { R } = PHYS;
    x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(this.bg, 0, 0);
    this.metres(x);
    const live = scene.balls.filter(b => b.on);
    const blot = (cx: number, cy: number, r: number, a: number) => { x.globalAlpha = a; x.drawImage(this.shadow.canvas, cx - r, cy - r, r * 2, r * 2); };
    for (const b of live) {
      const lamps = lampsFrom(b.x, b.y), all = lamps.reduce((s, l) => s + l.power * l.z, 0.05);
      // One shadow per lamp, thrown away from it, and a dark contact patch.
      for (const l of lamps) blot(b.x - l.x / l.z * R * 1.5, b.y - l.y / l.z * R * 1.5, R * 1.45, 1.05 * l.power * l.z / all);
      blot(b.x, b.y, R * 1.12, 0.5);
    }
    x.globalAlpha = 1;
    if (scene.call) this.drawCall(scene.call.pocket, scene.time);
    if (scene.guide) this.drawGuide(scene.guide);
    x.setTransform(1, 0, 0, 1, 0, 0);
    this.drawPockets();
    for (const b of live) this.drawBall(b);
    x.globalAlpha = scene.numbers;
    if (scene.numbers) for (const b of [...live].sort((p, q) => p.y - q.y)) if (b.id)
      this.drawNumber(b.id, this.ox + b.x * this.s, this.oy + (b.y - R * 0.35) * this.s, Math.max(7.5 * this.dpr, R * 0.6 * this.s));
    x.globalAlpha = 1;
    this.metres(x);
    const cue = scene.balls.find(b => b.id === 0)!;
    if (scene.hand && cue.on) {
      const r = R * (1.75 + 0.15 * Math.sin(scene.time * 5));
      x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 0.004; x.setLineDash([0.02, 0.012]);
      x.beginPath(); x.arc(cue.x, cue.y, r, 0, 7); x.stroke(); x.setLineDash([]);
    }
    if (scene.cue) this.drawCue(cue, scene.cue);
  }

  /** Nets with the balls lying in them, behind the cushions. A net is repainted only while it moves. */
  private drawPockets() {
    const c = this.x, { x: tx, y: ty, w, h } = TABLE_IMAGE;
    c.save(); this.metres(c); c.beginPath(); c.rect(tx, ty, w, h);
    for (const q of CUSHIONS) { q.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); }
    c.clip("evenodd"); c.setTransform(1, 0, 0, 1, 0, 0);
    this.nets.forEach((n, i) => {
      const net = this.piles.nets[i], key = [net.x, net.y, net.z].map((v) => Math.round(v * 5000)).join() + "," + this.s;
      if (n.key !== key) { n.key = key; n.ctx.setTransform(1, 0, 0, 1, 0, 0); paintNet(n.ctx, i, net, this.s); }
      const half = n.ctx.canvas.width / 2;
      c.drawImage(n.ctx.canvas, this.ox + POCKETS[i].x * this.s - half, this.oy + POCKETS[i].y * this.s - half);
    });
    for (const p of [...this.piles.balls].sort((a, b) => a.z - b.z)) this.drawPotted(p);
    c.restore();
  }

  /** A ball in a pocket: smaller and darker the deeper it lies, and hidden by the rim. */
  private drawPotted({ ball: b, pocket, z }: Potted) {
    const c = this.x, p = POCKETS[pocket], deep = Math.min(1, -z / 0.15), k = 1 - 0.2 * deep;      // further from the eye: smaller, and nearer the middle
    let px = this.ox + (p.x + (b.x - p.x) * k) * this.s, py = this.oy + (p.y + (b.y - p.y) * k) * this.s;
    const net = this.piles.nets[pocket], r = PHYS.R * this.s * k, sh = r * 1.35;
    px += net.x * deep * this.s; py += net.y * deep * this.s;
    const bx = (px - this.ox) / this.s, by = (py - this.oy) / this.s;
    c.save();
    if (z < -PHYS.R * 0.6) { c.beginPath(); c.arc(this.ox + p.x * this.s, this.oy + p.y * this.s, holeRadius(pocket) * this.s, 0, 7); c.clip(); }
    c.globalAlpha = 0.8 * deep; c.drawImage(this.shadow.canvas, px - sh, py - sh, sh * 2, sh * 2); c.globalAlpha = 1;
    this.drawBall(b, bx, by, k);
    const g = c.createRadialGradient(px, py, r * 0.2, px, py, r);        // the pocket shades a ball's sides more than its top
    g.addColorStop(0, `rgba(4,2,1,${0.56 * deep})`); g.addColorStop(1, `rgba(4,2,1,${0.86 * deep})`);
    c.fillStyle = g; c.beginPath(); c.arc(px, py, r + 0.6, 0, 7); c.fill();
    c.restore();
  }

  /* Rings on the pockets: all of them while one has to be called, then just that one. */
  private drawCall(pocket: number | null, time: number) {
    const x = this.x;
    POCKETS.forEach((p, i) => {
      if (pocket !== null && i !== pocket) return;
      const chosen = i === pocket, r = p.r + 0.012 + (chosen ? 0 : 0.006 * Math.sin(time * 4));
      x.strokeStyle = chosen ? "#ffc65c" : "rgba(255,226,170,.75)"; x.lineWidth = chosen ? 0.0075 : 0.0045;
      x.shadowColor = "#ffb030"; x.shadowBlur = 0.03 * this.s;
      x.beginPath(); x.arc(p.x, p.y, r, 0, 7); x.stroke(); x.shadowBlur = 0;
      if (chosen) { x.fillStyle = "#ffc65c"; x.beginPath(); x.arc(p.x, p.y, 0.013, 0, 7); x.fill(); }
    });
  }

  /** Where the balls will go. The lines end where the balls would. */
  private balls: Ball[] = [];
  private guideLines(g: Guide): GuideLines {
    const { R } = PHYS, dx = Math.cos(g.angle), dy = Math.sin(g.angle), legal = !g.ball || g.legal;
    const out: GuideLines = { lines: [[g.from.x, g.from.y, g.x - dx * R, g.y - dy * R]], x: g.x, y: g.y, legal };
    if (!legal) { const k = R * 0.7; out.lines.push([g.x - k, g.y - k, g.x + k, g.y + k]); return out; }
    if (!g.ball) return out;
    const apart = Math.hypot(g.ball.x - g.x, g.ball.y - g.y) || 1, nx = (g.ball.x - g.x) / apart, ny = (g.ball.y - g.y) / apart, c = dx * nx + dy * ny, L = 0.34 + 0.06 * (g.longer ?? 0);
    // As far as a cushion, a pocket or the next ball.
    const clear = (x: number, y: number, vx: number, vy: number, most: number) => this.balls.reduce((t, b) => (b.on && b.id && b !== g.ball ? Math.min(t, World.ballTime({ x, y, vx, vy }, { x: b.x, y: b.y, vx: 0, vy: 0 }, t)) : t), World.reach(x, y, vx, vy, most));
    const far = clear(g.ball.x, g.ball.y, nx, ny, L * c);
    out.lines.push([g.ball.x, g.ball.y, g.ball.x + nx * far, g.ball.y + ny * far]);
    const tx = dx - nx * c, ty = dy - ny * c, t = Math.hypot(tx, ty);      // stun line
    if (t < 0.05) return out;
    const ux = tx / t, uy = ty / t, end = clear(g.x, g.y, ux, uy, L * t + R);
    if (end > R) out.lines.push([g.x + ux * R, g.y + uy * R, g.x + ux * end, g.y + uy * end]);
    return out;
  }

  private drawGuide(guide: Guide) {
    const x = this.x, g = this.guideLines(guide);
    x.lineCap = 'round';
    g.lines.forEach(([a, b, c, d], i) => {
      const bad = !g.legal && i > 0;
      x.strokeStyle = bad ? '#ff4b3e' : 'rgba(255,255,255,.9)'; x.lineWidth = bad ? 0.006 : 0.0035;
      x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke();
    });
    x.strokeStyle = g.legal ? 'rgba(255,255,255,.9)' : '#ff4b3e'; x.lineWidth = g.legal ? 0.0035 : 0.006;
    x.beginPath(); x.arc(g.x, g.y, PHYS.R, 0, 7); x.stroke();
  }

  private drawCue(b: Ball, cue: NonNullable<Scene["cue"]>) {
    const x = this.x, L = PHYS.CUE, a = 0.0064, z = 0.0145, s = this.s;
    x.save(); x.translate(b.x, b.y); x.rotate(cue.angle + Math.PI); x.translate(PHYS.R + 0.012 + cue.pull * 0.28, 0);
    x.save(); x.shadowColor = "rgba(0,0,0,.6)"; x.shadowBlur = 0.018 * s; x.shadowOffsetX = 0.008 * s; x.shadowOffsetY = 0.016 * s;
    x.beginPath(); x.moveTo(0, -a); x.lineTo(L, -z); x.lineTo(L, z); x.lineTo(0, a); x.fillStyle = "#000"; x.fill(); x.restore();
    paintCue(x, cue.look, L, a, z);
    x.restore();
  }
}
