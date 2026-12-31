import { describe, expect, it } from "vitest";
import { clack, drop, room, thump, tip } from "../game/audio";

const RATE = 48000;
/** Average pitch of a sound, in Hz, weighted by energy. */
function centre(d: Float32Array) {
  let e = 0, m = 0;
  for (let f = 40; f < 12000; f += 40) {
    let re = 0, im = 0;
    for (let i = 0; i < d.length; i++) { re += d[i] * Math.cos(2 * Math.PI * f * i / RATE); im += d[i] * Math.sin(2 * Math.PI * f * i / RATE); }
    e += re * re + im * im; m += f * (re * re + im * im);
  }
  return m / e;
}
/** Seconds until 95% of the energy has gone by. */
function length(d: Float32Array) {
  const all = d.reduce((s, x) => s + x * x, 0);
  let s = 0, i = 0;
  while (s < 0.95 * all) s += d[i] ** 2, i++;
  return i / RATE;
}
const peak = (d: Float32Array) => d.reduce((m, x) => Math.max(m, Math.abs(x)), 0);

describe("sounds", () => {
  it("makes a clack a very short, bright click", () => {
    expect(length(clack(RATE, 2))).toBeLessThan(0.003);
    expect(centre(clack(RATE, 2))).toBeGreaterThan(1500);
  });
  it("makes harder hits louder and brighter", () => {
    expect(peak(clack(RATE, 4))).toBeGreaterThan(2 * peak(clack(RATE, 1)));
    expect(centre(clack(RATE, 6))).toBeGreaterThan(centre(clack(RATE, 0.3)) * 1.15);
  });
  it("orders them from dull to bright: cushion, tip, ball", () => {
    const [rail, cue, ball] = [thump, tip, clack].map((f) => centre(f(RATE, 2)));
    expect(rail).toBeLessThan(500);
    expect(cue).toBeGreaterThan(rail); expect(ball).toBeGreaterThan(cue);
  });
  it("never clips or goes wrong at any speed or sample rate", () => {
    for (const rate of [44100, 48000, 96000]) for (const f of [clack, thump, drop, tip]) for (const v of [0.02, 1, 12]) {
      const d = f(rate, v);
      expect(d.every(Number.isFinite)).toBe(true); expect(peak(d)).toBeLessThanOrEqual(1); expect(Math.abs(d[d.length - 1])).toBeLessThan(1e-4);
    }
    expect(room(RATE).every(Number.isFinite)).toBe(true);
  });
});
