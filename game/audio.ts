/*
 * Sounds worked out from what makes them, with no musical tones.
 * Two balls touch for about 0.3 ms. They ring far too high to hear, so the "clack" is only the air
 * they push as they change speed: one very short click, sharper the harder they hit. A cushion is
 * rubber on a wooden rail, so it is a slow, dull thump. All of it is heard inside a room.
 */
import type { ShotEvent } from "./physics";

type Mode = [hz: number, seconds: number, level: number];
const vary = (by: number) => 1 + (Math.random() * 2 - 1) * by;

/** Scale so the loudest sample is `peak`. */
function level(d: Float32Array, peak: number) {
  let top = 0;
  for (const x of d) top = Math.max(top, Math.abs(x));
  if (top) for (let i = 0; i < d.length; i++) d[i] *= peak / top;
  return d;
}
/** A push lasting `contact` seconds, as the air around a ball carries it. */
function push(rate: number, contact: number, seconds: number) {
  const d = new Float32Array(Math.ceil(rate * seconds)), force = (t: number) => t > 0 && t < contact ? Math.sin(Math.PI * t / contact) ** 1.5 : 0;
  // A moving sphere this size is loudest near 2.7 kHz and hardly rings: a wide band-pass.
  const w = 2 * Math.PI * 2700 / rate, al = Math.sin(w) / 1.414, a0 = 1 + al, a1 = -2 * Math.cos(w) / a0, a2 = (1 - al) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < d.length; i++) {
    const x = force(i / rate), y = al / a0 * (x - x2) - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = d[i] = y;
  }
  return d;
}
/** Wood and slate knocked by something soft: short, dull, uneven resonances that build up over `soft` seconds. */
function body(rate: number, seconds: number, soft: number, modes: Mode[]) {
  const d = new Float32Array(Math.ceil(rate * seconds));
  for (const [hz, decay, lv] of modes) {
    const w = 2 * Math.PI * hz * vary(0.04), a = lv * vary(0.25);
    for (let i = 0; i < d.length; i++) { const t = i / rate; d[i] += a * Math.sin(w * t) * Math.exp(-t / decay) * (1 - Math.exp(-t / soft)); }
  }
  return d;
}
/** Cloth, leather or net brushing: noise with the highs taken off. */
function brush(rate: number, seconds: number, cut: number, decay: number) {
  const d = new Float32Array(Math.ceil(rate * seconds)), k = 1 - Math.exp(-2 * Math.PI * cut / rate);
  let a = 0, b = 0;
  for (let i = 0; i < d.length; i++) { const t = i / rate; a += k * (Math.random() * 2 - 1 - a); b += k * (a - b); d[i] = b * Math.exp(-t / decay) * (1 - Math.exp(-t / 0.002)); }
  return d;
}
function mix(...parts: [Float32Array, number, number?][]) {
  const out = new Float32Array(Math.max(...parts.map(([d, , at = 0]) => d.length + at)));
  for (const [d, g, at = 0] of parts) for (let i = 0; i < d.length; i++) out[i + at] += d[i] * g;
  const fade = Math.min(200, out.length);                    // end in silence, not with a tick
  for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= i / fade;
  return out;
}
const loud = (v: number, full: number, power: number) => Math.min(1, (v / full) ** power);

/** Ball on ball at v m/s. Contact gets shorter, so the click brighter, as v grows (Hertz). */
export function clack(rate: number, v: number) {
  const click = level(push(rate, 0.00032 * Math.max(v, 0.05) ** -0.2 * vary(0.06), 0.012), 1);
  const slate = level(body(rate, 0.05, 0.0004, [[240, 0.009, 1], [520, 0.006, 0.8], [1130, 0.003, 0.6]]), 1);
  return level(mix([click, 1], [slate, 0.07]), 0.8 * loud(v, 6, 0.85));
}
/** Ball on cushion. */
export function thump(rate: number, v: number) {
  const rail = level(body(rate, 0.22, 0.003, [[92, 0.04, 1], [148, 0.032, 0.9], [236, 0.022, 0.6], [395, 0.013, 0.35], [640, 0.007, 0.15]]), 1);
  return level(mix([rail, 1], [level(brush(rate, 0.06, 700 + 150 * v, 0.012), 1), 0.35]), 0.5 * loud(v, 5, 1));
}
/** Ball into the pocket: the leather at the back, then the net catching it. */
export function drop(rate: number, v: number) {
  const back = level(body(rate, 0.2, 0.002, [[118, 0.04, 1], [205, 0.028, 0.8], [330, 0.018, 0.5], [560, 0.009, 0.3]]), 1);
  const net = level(brush(rate, 0.25, 1100, 0.05), 1), land = level(body(rate, 0.15, 0.005, [[86, 0.04, 1], [160, 0.025, 0.6]]), 1);
  return level(mix([back, 0.4 + 0.6 * loud(v, 3, 1)], [level(brush(rate, 0.05, 1500, 0.009), 1), 0.35], [net, 0.16, Math.round(rate * 0.03)], [land, 0.4, Math.round(rate * 0.12 * vary(0.15))]), 0.22 + 0.25 * loud(v, 4, 1));
}
/** Leather tip on the cue ball: softer than a clack, with a little of the wooden shaft in it. */
export function tip(rate: number, v: number) {
  const hit = level(push(rate, 0.0011 * Math.max(v, 0.3) ** -0.1, 0.012), 1);
  const shaft = level(body(rate, 0.08, 0.0006, [[310, 0.012, 1], [690, 0.008, 0.8], [1280, 0.005, 0.5], [2150, 0.003, 0.25]]), 1);
  return level(mix([hit, 1], [shaft, 0.45], [level(brush(rate, 0.02, 2500, 0.003), 1), 0.12]), 0.08 + 0.5 * loud(v, 7, 0.9));
}
/** What the room sends back after a single click: a few nearby surfaces, then a short, darkening tail. */
export function room(rate: number) {
  const d = new Float32Array(Math.ceil(rate * 0.45));
  let low = 0, sum = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / rate, k = 0.12 + 0.5 * Math.exp(-t / 0.05);
    low += k * (Math.random() * 2 - 1 - low);
    if (t > 0.006) d[i] = low * Math.exp(-t / 0.065) * Math.min(1, (t - 0.006) / 0.012);
  }
  for (const x of d) sum += x * x;
  for (let i = 0; i < d.length; i++) d[i] *= 0.3 / Math.sqrt(sum);
  for (const [ms, g] of [[4.1, 0.16], [7.3, -0.12], [11.8, 0.1], [17.2, 0.08], [23.9, -0.06]]) d[Math.round(rate * ms * vary(0.12) / 1000)] += g;
  return d;
}

export class Audio {
  on = true;
  private ctx: AudioContext | null = null;
  private out: AudioNode | null = null;
  private knocked = 0;

  /** Browsers only allow sound after a click, so call this from one. */
  wake() {
    try { this.ctx ??= new AudioContext(); this.ctx.resume().catch(() => {}); } catch { this.on = false; }
  }

  /** Everything goes to the speakers both directly and by way of the room; a limiter tames the break. */
  private connect(c: AudioContext) {
    const out = c.createGain(), echo = c.createConvolver(), limit = c.createDynamicsCompressor(), master = c.createGain();
    const ir = c.createBuffer(2, Math.ceil(c.sampleRate * 0.45), c.sampleRate);
    for (const side of [0, 1]) ir.getChannelData(side).set(room(c.sampleRate));
    master.gain.value = 0.7;                                  // the hardest break stays clear of crackling
    echo.normalize = false; echo.buffer = ir;
    limit.threshold.value = -6; limit.knee.value = 6; limit.ratio.value = 8; limit.attack.value = 0.001; limit.release.value = 0.08;
    out.connect(limit); out.connect(echo).connect(limit); limit.connect(master).connect(c.destination);
    return out;
  }

  private play(make: (rate: number, v: number) => Float32Array, v: number, wait = 0, dull = 0) {
    const c = this.ctx;
    if (!this.on || !c || c.state !== "running" || v < 0.02) return;
    this.out ??= this.connect(c);
    const d = make(c.sampleRate, v), b = c.createBuffer(1, d.length, c.sampleRate), s = c.createBufferSource();
    b.getChannelData(0).set(d); s.buffer = b;
    if (dull) { const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = dull; s.connect(f).connect(this.out); }
    else s.connect(this.out);
    s.start(c.currentTime + wait);
  }

  /** wait: seconds from now, so hits within one picture frame keep their own times. */
  event(e: ShotEvent, wait = 0) { this.play(e.type === "ball" ? clack : e.type === "rail" || e.type === "land" ? thump : drop, e.v, wait); }
  /** Balls touching down in a pocket: muffled, and not a rattle while they settle. */
  knock(v: number) {
    const now = this.ctx?.currentTime ?? 0;
    if (now - this.knocked < 0.06) return;
    this.knocked = now; this.play(clack, v, 0, 1800);
  }
  cue(v: number) { this.play(tip, v); }
}
