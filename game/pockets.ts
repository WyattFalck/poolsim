/* Potted balls: they drop into the pocket, knock about and pile up there. */
import { PHYS, POCKETS, rotateBall, type Ball } from "./physics";

const { R } = PHYS, CUP = 0.066 - R - 0.001, STEP = 1 / 480;
/** Height of the ball centres in the bottom layer, below the cloth at 0. */
const BOTTOM = -0.145;

export interface Potted { ball: Ball; pocket: number; z: number; vz: number; age: number }

/** How far the bottom of a net is from hanging still: sideways and downwards, metres, with speeds. */
export interface Net { x: number; y: number; z: number; vx: number; vy: number; vz: number }
const still = (): Net => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 });

export class PocketPiles {
  balls: Potted[] = [];
  nets = POCKETS.map(still);
  private left = 0;

  drop(ball: Ball, pocket: number, vx: number, vy: number) {
    // Leather takes most of the pace off a hard shot.
    const v = Math.hypot(vx, vy), k = v > 1 ? 1 / v : 1;
    this.balls.push({ ball: { ...ball, m: [...ball.m], vx: vx * k, vy: vy * k }, pocket, z: 0, vz: 0, age: 0 });
  }
  /** Take a ball back out: the cue ball in hand, or the 8 going back on its spot. */
  take(id: number) { this.balls = this.balls.filter((p) => p.ball.id !== id); }
  clear() { this.balls = []; this.nets = POCKETS.map(still); }
  /** True while something is still dropping. */
  get busy() { return this.balls.some((p) => p.age < 0.7); }

  /** Advance by dt seconds. Returns the hardest knock between balls, in m/s, for the sound. */
  update(dt: number): number {
    let knock = 0;
    this.left = Math.min(this.left + dt, 0.1);
    for (; this.left >= STEP; this.left -= STEP) for (let i = 0; i < POCKETS.length; i++) {
      const pile = this.balls.filter((p) => p.pocket === i);
      this.swing(this.nets[i], pile, POCKETS[i]);
      if (pile.some((p) => p.age < 3)) knock = Math.max(knock, this.step(pile, i));   // settled piles cost nothing
    }
    return knock;
  }

  /** A net is a light, damped spring, pulled towards the balls lying in it. */
  private swing(n: Net, pile: Potted[], c: { x: number; y: number }) {
    const STIFF = 380, DAMP = 6, load = Math.min(pile.length, 5), mean = (k: "x" | "y") => pile.reduce((s, p) => s + p.ball[k] - c[k], 0) / (pile.length || 1);
    const pull = (at: number, v: number, rest: number) => v + ((rest - at) * STIFF - v * DAMP) * STEP;
    n.vx = pull(n.x, n.vx, 0.12 * mean("x")); n.vy = pull(n.y, n.vy, 0.12 * mean("y")); n.vz = pull(n.z, n.vz, 0.003 * load);
    n.x += n.vx * STEP; n.y += n.vy * STEP; n.z += n.vz * STEP;
    const d = Math.hypot(n.x, n.y), far = 0.015;
    if (d > far) { n.x *= far / d; n.y *= far / d; }
    n.z = Math.max(-0.012, Math.min(0.03, n.z));
  }

  private step(pile: Potted[], pocket: number): number {
    const c = POCKETS[pocket], net = this.nets[pocket], floor = BOTTOM - 0.047 * Math.max(0, Math.ceil(pile.length / 3) - 3);   // a full pocket sags
    const calm = Math.min(...pile.map((p) => p.age)) > 1.5 ? 0.97 : 0.998;   // the newest ball is down: let the pile come to rest
    let knock = 0;
    for (const p of pile) {
      const b = p.ball;
      p.age += STEP;
      const dx = b.x - c.x, dy = b.y - c.y, d = Math.hypot(dx, dy), over = d - CUP;
      p.vz -= PHYS.G * STEP * (over > 0.004 ? 0.35 : 1);              // still tipping over the edge
      if (over > 0) {
        const nx = dx / d, ny = dy / d, out = b.vx * nx + b.vy * ny;
        if (out > 0) { net.vx += 0.28 * out * nx; net.vy += 0.28 * out * ny; b.vx -= 1.35 * out * nx; b.vy -= 1.35 * out * ny; }
        const pull = over < 0.004 ? over : (p.z < -0.7 * R ? 3 : 0.7) * STEP;   // slides off the rim, then the wall is firm
        b.x -= nx * pull; b.y -= ny * pull;
      }
      b.x += b.vx * STEP; b.y += b.vy * STEP; p.z += p.vz * STEP;
      if (p.z < floor) { net.vz += 0.25 * Math.max(0, -p.vz - 0.1); p.z = floor; p.vz = p.vz < -0.3 ? -0.25 * p.vz : 0; b.vx *= 0.97; b.vy *= 0.97; }
      b.vx *= calm; b.vy *= calm;
      b.wx = -b.vy / R; b.wy = b.vx / R; b.wz = 0;
      if (Math.hypot(b.vx, b.vy) > 0.02) rotateBall(b, STEP);
    }
    // A crowded pocket needs a few passes before balls, wall and floor all agree.
    for (let pass = 0; pass < 10; pass++) {
      for (let i = 0; i < pile.length; i++) for (let j = i + 1; j < pile.length; j++) {
        const p = pile[i], q = pile[j], a = p.ball, b = q.ball;
        let nx = b.x - a.x, ny = b.y - a.y, nz = q.z - p.z;
        const d = Math.hypot(nx, ny, nz) || 1e-6;
        if (d >= 2 * R) continue;
        nx /= d; ny /= d; nz /= d;
        const push = (2 * R - d) / 2, vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny + (p.vz - q.vz) * nz;
        a.x -= nx * push; a.y -= ny * push; p.z -= nz * push; b.x += nx * push; b.y += ny * push; q.z += nz * push;
        if (vn <= 0) continue;
        const jn = vn * (vn > 0.15 ? 0.7 : 0.5);
        a.vx -= jn * nx; a.vy -= jn * ny; p.vz -= jn * nz; b.vx += jn * nx; b.vy += jn * ny; q.vz += jn * nz;
        knock = Math.max(knock, vn);
      }
      for (const p of pile) {
        const b = p.ball, dx = b.x - c.x, dy = b.y - c.y, d = Math.hypot(dx, dy);
        if (p.z < floor) p.z = floor;
        if (p.z < -0.7 * R && d > CUP && d < CUP + 0.006) { b.x = c.x + dx * CUP / d; b.y = c.y + dy * CUP / d; }
      }
    }
    return knock;
  }
}
