/* Billiard physics in SI units (metres, seconds, radians).
 *
 * Frame: origin at the top-left nose of the cushions, x right, y down the
 * screen, z up out of the cloth towards the camera. Every cross product uses the
 * usual component formula, so spin and torque are consistent with each other.
 *
 * Balls have full 3D angular velocity. The cloth applies sliding friction
 * until the contact point stops slipping, then rolling resistance. Collisions are
 * found by time of impact inside each step, so fast balls never tunnel and cut
 * angles do not depend on the step size.
 */

export const PHYS = {
  CUE: 1.47,                   // length of a cue: 58 inches
  W: 2.24, H: 1.12,            // 8 ft table, nose to nose
  R: 0.028575, G: 9.81,
  MU_SLIDE: 0.2,               // ball on cloth, slipping
  MU_ROLL: 0.012,              // rolling resistance
  SPIN_DECAY: 10.9,            // rad/s^2 lost from vertical-axis spin
  E_BALL: 0.95,                // ball-ball restitution
  MU_RAIL: 0.2,                // ball on cushion friction
  NOSE_SIN: 0.27,              // cushion nose is 0.27 R above the ball's centre
  M: 0.17, K_HERTZ: 5.2e8,     // ball mass; contact stiffness of phenolic resin, N/m^1.5
  TOUCH: 5e-5,                 // balls this close count as touching
  DT: 1 / 500,
  RAIL: 0.05,                  // cushion depth
  V_MAX: 9,                    // cue ball speed at full power
  E_BED: 0.55,                 // ball dropped on the cloth
  RAIL_TOP: 0.0363, WOOD: 0.14, FLOOR: -0.8      // height of the cushions, how far out the table goes, and the floor
};

type Point = [number, number];

export interface Ball {
  id: number; x: number; y: number;
  vx: number; vy: number;                  // m/s
  wx: number; wy: number; wz: number;      // rad/s
  z: number; vz: number;                   // height above resting on the cloth, for a ball in the air
  on: boolean;                             // still on the table
  m: number[];                             // the ball's local axes as columns; column 0 is the number's axis
}
/** x, y: where ball a was. */
export type BallHit = { type: "ball"; a: number; b: number; v: number; x: number; y: number };
/** Came down on the cloth or the rails. */
export type Landing = { type: "land"; a: number; v: number };
/** Left the table and hit the floor. */
export type Off = { type: "off"; a: number; v: number };
/** jaw: inside a pocket mouth rather than on the straight cushion. */
export type RailHit = { type: "rail"; a: number; v: number; x: number; y: number; jaw: boolean };
export type Pot = { type: "pot"; a: number; pocket: number; v: number; x: number; y: number; vx: number; vy: number };
export type ShotEvent = BallHit | RailHit | Pot | Landing | Off;
export interface Pocket {
  x: number; y: number; r: number; side: boolean;
  ax: number; ay: number;                  // where to aim a ball
  ux: number; uy: number;                  // direction into the pocket
}
type Contact = { t: number; nx: number; ny: number; jaw: boolean };
type Segment = { ax: number; ay: number; tx: number; ty: number; nx: number; ny: number; len: number; jaw: boolean };
type Mover = Pick<Ball, "x" | "y" | "vx" | "vy">;

/* Pockets and cushions -------------------------------------------------- */
const CORNER_CUT = 0.088, SIDE_CUT = 0.065;
export const POCKETS: Pocket[] = (() => {
  const { W, H } = PHYS, o = 0.02, s = 0.04;
  const corner = (x: number, y: number, dx: number, dy: number): Pocket => ({
    x: x + dx * o, y: y + dy * o, r: 0.062, side: false,
    ax: x - dx * 0.012, ay: y - dy * 0.012,
    ux: dx * Math.SQRT1_2, uy: dy * Math.SQRT1_2
  });
  const side = (y: number, dy: number): Pocket => ({ x: W / 2, y: y + dy * s, r: 0.052, side: true, ax: W / 2, ay: y, ux: 0, uy: dy });
  return [corner(0, 0, -1, -1), side(0, -1), corner(W, 0, 1, -1),
          corner(0, H, -1, 1), side(H, 1), corner(W, H, 1, 1)];
})();

/* Each cushion is a 4-point polygon: jaw end, nose, nose, jaw end. */
export const CUSHIONS: Point[][] = (() => {
  const { W, H, RAIL: d } = PHYS, c = CORNER_CUT, m = SIDE_CUT;
  const cj = d * Math.tan(52 * Math.PI / 180);   // 142 degree corner jaws
  const sj = d * Math.tan(14 * Math.PI / 180);   // 104 degree side jaws
  const left: Point[] = [[c - cj, -d], [c, 0], [W / 2 - m, 0], [W / 2 - m + sj, -d]];
  const mx = (p: Point[]) => p.map(([x, y]): Point => [W - x, y]), my = (p: Point[]) => p.map(([x, y]): Point => [x, H - y]);
  const end: Point[] = [[-d, c - cj], [0, c], [0, H - c], [-d, H - c + cj]];
  return [left, mx(left), my(left), mx(my(left)), end, mx(end)];
})();

const SEGMENTS: Segment[] = [], NOSES: { x: number; y: number }[] = [];
for (const p of CUSHIONS) {
  const cx = (p[0][0] + p[3][0]) / 2, cy = (p[0][1] + p[3][1]) / 2;
  for (let i = 0; i < 3; i++) {
    const [ax, ay] = p[i], [bx, by] = p[i + 1];
    const len = Math.hypot(bx - ax, by - ay), tx = (bx - ax) / len, ty = (by - ay) / len;
    let nx = -ty, ny = tx;
    if ((cx - ax) * nx + (cy - ay) * ny > 0) { nx = -nx; ny = -ny; }  // face away from the rubber
    SEGMENTS.push({ ax, ay, tx, ty, nx, ny, len, jaw: i !== 1 });
  }
  NOSES.push({ x: p[1][0], y: p[1][1] }, { x: p[2][0], y: p[2][1] });
}

export function makeBall(id: number, x: number, y: number): Ball {
  return { id, x, y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, z: 0, vz: 0, on: true, m: [0, 0, 1, 1, 0, 0, 0, 1, 0] };
}

export function rotateBall(b: Ball, dt: number) {
  const w = Math.hypot(b.wx, b.wy, b.wz);
  if (w < 1e-6) return;
  const x = b.wx / w, y = b.wy / w, z = b.wz / w, c = Math.cos(w * dt), s = Math.sin(w * dt), m = b.m;
  for (let i = 0; i < 9; i += 3) {
    const a = m[i], e = m[i + 1], f = m[i + 2], k = (x * a + y * e + z * f) * (1 - c);
    m[i] = a * c + (y * f - z * e) * s + x * k;
    m[i + 1] = e * c + (z * a - x * f) * s + y * k;
    m[i + 2] = f * c + (x * e - y * a) * s + z * k;
  }
}

const inAir = (b: Ball) => b.z !== 0 || b.vz !== 0;
const isMoving = (b: Ball) => inAir(b) || b.vx !== 0 || b.vy !== 0 || b.wx !== 0 || b.wy !== 0 || b.wz !== 0;

export class World {
  balls: Ball[];
  log: ShotEvent[] = [];
  time = 0;
  spinVisuals = false;                     // track orientation; only the drawn table needs it
  private touching = new Map<number, number>();   // compressed pairs and their closing speed

  constructor(balls: Ball[] = []) { this.balls = balls; }

  clone() {
    return new World(this.balls.map(b => ({ ...b, m: b.m })));   // m is never touched without spinVisuals
  }
  ball(id: number): Ball { return this.balls.find(b => b.id === id)!; }
  get moving() { return this.balls.some(b => b.on && isMoving(b)); }

  /* Strike the cue ball. side/top are tip offsets in ball radii. lift: how steeply the cue points down, in
   * radians; the ball is then squeezed against the slate and springs up off it. */
  strike(angle: number, speed: number, side = 0, top = 0, lift = 0) {
    const b = this.ball(0), dx = Math.cos(angle), dy = Math.sin(angle), k = 5 * speed / (2 * PHYS.R);
    const rx = -dy * side, ry = dx * side, rz = top;      // tip offset; player's right is (-dy, dx)
    b.vx = dx * speed; b.vy = dy * speed;
    b.wx = -rz * dy * k; b.wy = rz * dx * k; b.wz = (rx * dy - ry * dx) * k;
    if (lift > 0) {
      const c = Math.cos(lift), s = Math.sin(lift), ox = rx + dx * s * top, oy = ry + dy * s * top, oz = top * c, ax = dx * c, ay = dy * c, az = -s;
      b.vx = speed * ax; b.vy = speed * ay;
      b.wx = (oy * az - oz * ay) * k; b.wy = (oz * ax - ox * az) * k; b.wz = (ox * ay - oy * ax) * k;
      World.bounce(b, speed * s);
    }
    this.log = []; this.time = 0;
  }

  /** Ball b meets the cloth at speed v: it springs back, and the cloth grips it for that moment. */
  private static bounce(b: Ball, v: number) {
    const { R, MU_SLIDE, E_BED } = PHYS, ux = b.vx - R * b.wy, uy = b.vy + R * b.wx, u = Math.hypot(ux, uy);
    b.vz = v > 0.25 ? E_BED * v : 0;
    if (u < 1e-9) return;
    const j = -Math.min(MU_SLIDE * (v + b.vz), u * 2 / 7) / u, ax = j * ux, ay = j * uy;
    b.vx += ax; b.vy += ay; b.wx += 2.5 * ay / R; b.wy -= 2.5 * ax / R;
  }

  /** After a step in the air: has it come down on the cloth, the rails or the floor? */
  private land(b: Ball) {
    const { R, W, H, RAIL_TOP, WOOD, FLOOR } = PHYS, out = Math.max(-b.x, b.x - W, -b.y, b.y - H);
    const near = Math.min(...POCKETS.map(p => Math.hypot(b.x - p.x, b.y - p.y) - p.r));
    const ground = out <= 0 || near < 0 ? 0 : out < WOOD ? RAIL_TOP : FLOOR;
    if (b.z > ground || b.vz > 0) return;
    const v = -b.vz;
    if (ground === FLOOR) {
      this.log.push({ type: 'off', a: b.id, v });
      b.on = false; b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = b.z = 0; return;
    }
    b.z = ground; World.bounce(b, v);
    if (v > 0.3) this.log.push({ type: 'land', a: b.id, v });
    if (ground) {
      if (b.vz) return;                                                       // it may still hop back
      const x = b.x < 0 ? -1 : b.x > W ? 1 : 0, y = b.y < 0 ? -1 : b.y > H ? 1 : 0;      // it rolls off the outside
      b.vx = x * 0.6; b.vy = y * 0.6; b.vz = 0.5;
    } else if (near > 0.05) { b.x = Math.max(R, Math.min(W - R, b.x)); b.y = Math.max(R, Math.min(H - R, b.y)); }      // beside the cushion, not in it
  }

  /** ballTime for balls at different heights. */
  private static airTime(a: Ball, b: Ball, max: number) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, vx = b.vx - a.vx, vy = b.vy - a.vy, vz = b.vz - a.vz;
    const h = dx * vx + dy * vy + dz * vz;
    if (h >= -1e-9) return Infinity;
    const c = dx * dx + dy * dy + dz * dz - 4 * PHYS.R * PHYS.R;
    if (c <= 0) return 0;
    const q = vx * vx + vy * vy + vz * vz, disc = h * h - q * c;
    if (disc < 0) return Infinity;
    const t = (-h - Math.sqrt(disc)) / q;
    return t <= max ? t : Infinity;
  }
  /** One ball comes down on, or clips, another. */
  private collideAir(a: Ball, b: Ball) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz), nx = dx / l, ny = dy / l, nz = dz / l;
    const vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny + (a.vz - b.vz) * nz, jn = vn * (1 + (vn < 0.01 ? 0.5 : PHYS.E_BALL)) / 2;
    a.vx -= jn * nx; a.vy -= jn * ny; a.vz -= jn * nz; b.vx += jn * nx; b.vy += jn * ny; b.vz += jn * nz;
    for (const c of [a, b]) if (c.z <= 0 && c.vz < 0) World.bounce(c, -c.vz);      // pressed into the cloth
    this.log.push({ type: 'ball', a: a.id, b: b.id, v: vn, x: a.x, y: a.y });
  }

  private friction(b: Ball, dt: number) {
    const { R, G, MU_SLIDE, MU_ROLL, SPIN_DECAY } = PHYS;
    const ux = b.vx - R * b.wy, uy = b.vy + R * b.wx, u = Math.hypot(ux, uy);  // slip at the cloth
    const grip = 3.5 * MU_SLIDE * G * dt;
    if (u > grip) {
      const ax = -MU_SLIDE * G * dt * ux / u, ay = -MU_SLIDE * G * dt * uy / u;
      b.vx += ax; b.vy += ay;
      b.wx += 2.5 * ay / R; b.wy -= 2.5 * ax / R;
    } else {
      b.vx -= ux * 2 / 7; b.vy -= uy * 2 / 7;                                  // slip ends in this step
      const v = Math.hypot(b.vx, b.vy), dv = MU_ROLL * G * dt;
      if (v <= dv) b.vx = b.vy = b.wx = b.wy = 0;
      else {
        b.vx *= 1 - dv / v; b.vy *= 1 - dv / v;
        b.wx = -b.vy / R; b.wy = b.vx / R;
      }
    }
    const dw = SPIN_DECAY * dt;
    b.wz = Math.abs(b.wz) <= dw ? 0 : b.wz - Math.sign(b.wz) * dw;
  }

  /* Time until two balls touch, or Infinity. */
  static ballTime(a: Mover, b: Mover, max: number) {
    const dx = b.x - a.x, dy = b.y - a.y, vx = b.vx - a.vx, vy = b.vy - a.vy;
    const h = dx * vx + dy * vy;
    if (h >= -1e-12) return Infinity;
    const c = dx * dx + dy * dy - 4 * PHYS.R * PHYS.R;
    if (c <= 0) return 0;
    const q = vx * vx + vy * vy, disc = h * h - q * c;
    if (disc < 0) return Infinity;
    const t = (-h - Math.sqrt(disc)) / q;
    return t <= max ? t : Infinity;
  }

  /* First cushion contact within max seconds: {t, nx, ny} with n pointing at the ball. */
  static railHit(b: Mover, max: number): Contact | null {
    const { R, W, H } = PHYS, ex = Math.abs(b.vx) * max + R, ey = Math.abs(b.vy) * max + R;
    if (b.x > ex && b.x < W - ex && b.y > ey && b.y < H - ey) return null;
    let best: Contact | null = null;
    for (const s of SEGMENTS) {
      const vn = b.vx * s.nx + b.vy * s.ny;
      if (vn >= -1e-9) continue;
      const d = (b.x - s.ax) * s.nx + (b.y - s.ay) * s.ny;
      if (d < R - 0.015) continue;
      const t = Math.max(0, (R - d) / vn);
      if (t > max || (best && t >= best.t)) continue;
      const along = (b.x + b.vx * t - s.ax) * s.tx + (b.y + b.vy * t - s.ay) * s.ty;
      if (along >= 0 && along <= s.len) best = { t, nx: s.nx, ny: s.ny, jaw: s.jaw };
    }
    const q = b.vx * b.vx + b.vy * b.vy;
    for (const p of NOSES) {
      const dx = b.x - p.x, dy = b.y - p.y, h = dx * b.vx + dy * b.vy;
      if (h >= -1e-12) continue;
      const c = dx * dx + dy * dy - R * R, disc = h * h - q * c;
      if (disc < 0) continue;
      const t = Math.max(0, (-h - Math.sqrt(disc)) / q);
      if (t > max || (best && t >= best.t)) continue;
      const nx = dx + b.vx * t, ny = dy + b.vy * t, l = Math.hypot(nx, ny);
      best = { t, nx: nx / l, ny: ny / l, jaw: true };
    }
    return best;
  }

  /* Friction between two ball surfaces for a normal impulse jn (per unit mass),
   * n pointing from a to b. This is what makes throw and passes on spin. */
  private static rub(a: Ball, b: Ball, nx: number, ny: number, jn: number) {
    const { R } = PHYS, tx = -ny, ty = nx, sx = a.wx + b.wx, sy = a.wy + b.wy, sz = a.wz + b.wz;
    const ut = (a.vx - b.vx) * tx + (a.vy - b.vy) * ty + R * sz;
    const uz = R * (sx * ny - sy * nx), u = Math.hypot(ut, uz);
    if (u < 1e-9) return;
    const mu = 0.00995 + 0.108 * Math.exp(-1.088 * u);             // slippery when fast
    const j = Math.min(mu * jn, u / 7), jt = -j * ut / u, jz = -j * uz / u, k = 2.5 / R;
    a.vx += jt * tx; a.vy += jt * ty; b.vx -= jt * tx; b.vy -= jt * ty;
    const wx = k * ny * jz, wy = -k * nx * jz, wz = k * jt;        // same change for both balls
    a.wx += wx; a.wy += wy; a.wz += wz; b.wx += wx; b.wy += wy; b.wz += wz;
  }

  collideBalls(a: Ball, b: Ball) {
    let nx = b.x - a.x, ny = b.y - a.y;
    const l = Math.hypot(nx, ny); nx /= l; ny /= l;
    const vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    const jn = vn * (1 + (vn < 0.01 ? 0.5 : PHYS.E_BALL)) / 2;     // impulse per unit mass
    a.vx -= jn * nx; a.vy -= jn * ny; b.vx += jn * nx; b.vy += jn * ny;
    World.rub(a, b, nx, ny, jn);
    this.log.push({ type: 'ball', a: a.id, b: b.id, v: vn, x: a.x, y: a.y });
  }

  /* Is a third ball resting against a or b? */
  private static clustered(live: Ball[], a: Ball, b: Ball) {
    const lim = (2 * PHYS.R + PHYS.TOUCH) ** 2;
    return live.some(c => c !== a && c !== b &&
      ((c.x - a.x) ** 2 + (c.y - a.y) ** 2 < lim || (c.x - b.x) ** 2 + (c.y - b.y) ** 2 < lim));
  }

  /* Balls hit while touching others (the rack above all) push on each other at
   * the same moment, which one-at-a-time impulses get wrong. For that instant,
   * integrate real Hertzian contact forces with a microsecond step. */
  private squeeze(live: Ball[], time: number) {
    const { R, K_HERTZ, M, E_BALL } = PHYS, h = 4e-6, near: [Ball, Ball, number][] = [], touching = this.touching;
    const reach = Math.max(...live.map(b => Math.hypot(b.vx, b.vy))) * 2 * time + 0.001;
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++)
      if (Math.hypot(live[i].x - live[j].x, live[i].y - live[j].y) < 2 * R + reach) near.push([live[i], live[j], live[i].id * 16 + live[j].id]);
    for (let left = time; left > 0; left -= h) {
      const dt = Math.min(h, left);
      for (const [a, b, key] of near) {
        let nx = b.x - a.x, ny = b.y - a.y;
        const q = nx * nx + ny * ny;
        if (q >= 4 * R * R) { if (touching.size) touching.delete(key); continue; }
        const l = Math.sqrt(q), depth = 2 * R - l; nx /= l; ny /= l;
        const vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        let v0 = touching.get(key);
        if (v0 === undefined) { v0 = Math.max(vn, 0.05); touching.set(key, v0); if (vn > 0) this.log.push({ type: 'ball', a: a.id, b: b.id, v: vn, x: a.x, y: a.y }); }
        const jn = Math.max(0, K_HERTZ * depth * Math.sqrt(depth) * (1 + 1.5 * (1 - E_BALL) * vn / v0)) * dt / M;
        a.vx -= jn * nx; a.vy -= jn * ny; b.vx += jn * nx; b.vy += jn * ny;
        World.rub(a, b, nx, ny, jn);
      }
      for (const b of live) if (b.vx !== 0 || b.vy !== 0) {
        const r = World.railHit(b, dt);
        if (r) this.collideRail(b, r.nx, r.ny, r.jaw);
        b.x += b.vx * dt; b.y += b.vy * dt;
      }
    }
  }

  collideRail(b: Ball, nx: number, ny: number, jaw = false) {
    const { R, MU_RAIL, NOSE_SIN: s } = PHYS, c = Math.sqrt(1 - s * s);
    const vn = -(b.vx * nx + b.vy * ny);
    const e = Math.max(0.6, 0.88 - 0.035 * vn);
    // Contact point direction from the ball's centre: into the rubber and slightly up.
    const rx = -nx * c, ry = -ny * c, rz = s;
    let ux = b.vx + R * (b.wy * rz - b.wz * ry), uy = b.vy + R * (b.wz * rx - b.wx * rz);
    let uz = R * (b.wx * ry - b.wy * rx);
    const ur = ux * rx + uy * ry + uz * rz;
    ux -= ur * rx; uy -= ur * ry; uz -= ur * rz;
    const u = Math.hypot(ux, uy, uz), jn = vn * (1 + e);
    b.vx += jn * nx; b.vy += jn * ny;
    if (u > 1e-9) {
      const j = -Math.min(MU_RAIL * jn / c, u * 2 / 7) / u, jx = j * ux, jy = j * uy, jz = j * uz, k = 2.5 / R;
      b.vx += jx; b.vy += jy;
      b.wx += k * (ry * jz - rz * jy); b.wy += k * (rz * jx - rx * jz); b.wz += k * (rx * jy - ry * jx);
    }
    this.log.push({ type: 'rail', a: b.id, v: vn, x: b.x, y: b.y, jaw });
  }

  step(dt = PHYS.DT) {
    const live = this.balls.filter(b => b.on);
    for (const b of live) if (isMoving(b)) {
      if (inAir(b)) b.vz -= PHYS.G * dt; else this.friction(b, dt);
      if (this.spinVisuals) rotateBall(b, dt);
    }
    let left = dt;
    // Pushing in a cluster is worked out on the flat; whatever is in the air flies on meanwhile.
    const cluster = (time: number) => {
      this.squeeze(live.filter(b => !inAir(b)), time);
      for (const b of live) if (inAir(b)) { b.x += b.vx * time; b.y += b.vy * time; b.z += b.vz * time; }
    };
    if (this.touching.size) { cluster(dt); left = 0; }   // still compressed from the last step
    for (let n = 0; n < 400 && left > 0; n++) {
      let t = left;
      let hit: { a: Ball; b: Ball } | { a: Ball; r: Contact } | null = null;
      for (let i = 0; i < live.length; i++) {
        const a = live[i], up = inAir(a), still = !up && a.vx === 0 && a.vy === 0;
        for (let j = i + 1; j < live.length; j++) {
          const b = live[j];
          if (still && b.vx === 0 && b.vy === 0 && !inAir(b)) continue;
          const k = up || inAir(b) ? World.airTime(a, b, t) : World.ballTime(a, b, t);
          if (k < t || (k === t && !hit)) { t = k; hit = { a, b }; }
        }
        if (still || a.z >= PHYS.RAIL_TOP) continue;                        // over the cushion
        const r = World.railHit(a, t);
        if (r && (r.t < t || !hit)) { t = r.t; hit = { a, r }; }
      }
      for (const b of live) { b.x += b.vx * t; b.y += b.vy * t; b.z += b.vz * t; }
      left -= t;
      if (!hit) break;
      if ("b" in hit) {
        if (inAir(hit.a) || inAir(hit.b)) { this.collideAir(hit.a, hit.b); continue; }
        if (World.clustered(live.filter(b => !inAir(b)), hit.a, hit.b)) { cluster(left); break; }
        this.collideBalls(hit.a, hit.b);
      } else this.collideRail(hit.a, hit.r.nx, hit.r.ny, hit.r.jaw);
    }
    // Balls left just touching can nudge each other for ever, by less than anyone could see.
    if (this.touching.size && live.every(b => !inAir(b) && Math.hypot(b.vx, b.vy) < 5e-4 && Math.hypot(b.wx, b.wy) * PHYS.R < 5e-4)) {
      for (const b of live) b.vx = b.vy = b.wx = b.wy = 0;
      this.touching.clear();
    }
    this.time += dt;
    for (const b of live) {
      if (inAir(b)) this.land(b);
      if (!b.on || b.z >= PHYS.R) continue;                                  // gone, or passing over
      if (b.x > 0.09 && b.x < PHYS.W - 0.09 && b.y > 0.03 && b.y < PHYS.H - 0.03) continue;
      POCKETS.forEach((p, i) => {
        if (b.on && Math.hypot(b.x - p.x, b.y - p.y) < p.r) {
          this.log.push({ type: 'pot', a: b.id, pocket: i, v: Math.hypot(b.vx, b.vy), x: b.x, y: b.y, vx: b.vx, vy: b.vy });
          b.on = false; b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = b.z = 0;
        }
      });
    }
  }

  run(max = 40) { while (this.moving && this.time < max) this.step(); return this; }

  /* Can a ball sit here without touching a cushion or another ball? */
  free(x: number, y: number, ignore = 0) {
    const { R, W, H } = PHYS;
    return x >= R && x <= W - R && y >= R && y <= H - R &&
      this.balls.every(b => !b.on || b.id === ignore || Math.hypot(b.x - x, b.y - y) > 2 * R + 0.0005);
  }

  /** Put a ball on the foot spot, or as near behind it as there is room, or failing that in front. */
  spot(id: number) {
    const b = this.ball(id), { W, H, R } = PHYS, foot = W * 0.75;
    Object.assign(b, { x: foot, y: H / 2, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, z: 0, vz: 0, on: true });
    while (!this.free(b.x, b.y, id) && b.x < W - R) b.x += 0.004;
    if (this.free(b.x, b.y, id)) return;
    for (b.x = foot; !this.free(b.x, b.y, id) && b.x > R; ) b.x -= 0.004;
  }

  /** Straight pool: rack the potted balls again round the last one, which stays put along with the cue
   *  ball unless they are in the way. Returns true if the cue ball was, and is now in hand. */
  refill(rand: () => number = Math.random): boolean {
    const { W, H, R } = PHYS, cue = this.ball(0), last = this.balls.find(b => b.id && b.on), places = triangle(rand).slice(last ? 1 : 0);
    const inWay = (b: Ball) => places.some(p => Math.hypot(b.x - p.x, b.y - p.y) < 2 * R + 0.001);
    const off = shuffled(this.balls.filter(b => b.id && !b.on), rand), cueInWay = cue.on && inWay(cue);
    if (last && inWay(last)) {
      const clear = (x: number) => !cue.on || cueInWay || Math.hypot(cue.x - x, cue.y - H / 2) > 2 * R + 0.001;
      last.x = clear(W / 4) ? W / 4 : W / 2; last.y = H / 2;
    }
    off.forEach((b, i) => Object.assign(b, { ...places[i], vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, z: 0, vz: 0, on: true }));
    return cueInWay;
  }

  /** Is this ball resting in the mouth of a pocket? From there it cannot be banked. */
  inJaws(id: number): boolean {
    const b = this.ball(id), { W, H, R } = PHYS, e = 0.001;
    return b.on && (b.x < R - e || b.x > W - R + e || b.y < R - e || b.y > H - R + e);
  }

  /** How far a ball at x, y can go in direction ux, uy before a cushion stops it or it drops into a pocket. */
  static reach(x: number, y: number, ux: number, uy: number, max: number): number {
    let t = World.railHit({ x, y, vx: ux, vy: uy }, max)?.t ?? max;
    for (const p of POCKETS) {
      const dx = p.x - x, dy = p.y - y, along = dx * ux + dy * uy, disc = p.r * p.r - (dx * dx + dy * dy - along * along);
      if (along > 0 && disc > 0) t = Math.min(t, Math.max(0, along - Math.sqrt(disc)));
    }
    return t;
  }

  /** What a cue ball played with a raised cue touches first, found by playing the shot on a copy of the table. */
  traceJump(angle: number, speed: number, side: number, top: number, lift: number): { x: number; y: number; ball: Ball | null } {
    const w = this.clone(), c = w.ball(0); w.strike(angle, speed, side, top, lift);
    while (w.moving && w.time < 1.5) {
      w.step();
      for (const e of w.log) {
        if (e.type === "ball" && (e.a === 0 || e.b === 0)) return { x: e.a ? c.x : e.x, y: e.a ? c.y : e.y, ball: this.ball(e.a || e.b) };
        if (e.a === 0 && (e.type === "rail" || e.type === "pot")) return { x: e.x, y: e.y, ball: null };
      }
      if (!c.on || c.z < 0) break;
    }
    return { x: c.x, y: c.y, ball: null };
  }

  /** The ball a shot is meant for: the first in its way, or for one off a cushion the nearest of these. */
  aimedAt(angle: number, targets: number[]): Ball | null {
    const c = this.ball(0), far = (b: Ball) => Math.hypot(b.x - c.x, b.y - c.y);
    return this.trace(angle).ball ?? this.balls.filter((b) => b.on && targets.includes(b.id)).sort((a, b) => far(a) - far(b))[0] ?? null;
  }
  /* What a cue ball sent along `angle` touches first, for the aiming line. */
  trace(angle: number): { x: number; y: number; ball: Ball | null } {
    const c = this.ball(0), p = { ...c, vx: Math.cos(angle), vy: Math.sin(angle) };
    let t = World.reach(p.x, p.y, p.vx, p.vy, 5), ball: Ball | null = null;
    for (const b of this.balls) if (b.on && b.id !== 0) {
      const k = World.ballTime(p, { x: b.x, y: b.y, vx: 0, vy: 0 }, t);
      if (k < t) { t = k; ball = b; }
    }
    return { x: p.x + p.vx * t, y: p.y + p.vy * t, ball };
  }
}

function shuffled<T>(a: T[], rand: () => number): T[] {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/** Places in a tight rack, front ball first. Rows of 1 to 5 make the triangle, 1 2 3 2 1 the nine-ball diamond. */
function triangle(rand: () => number, rows = [1, 2, 3, 4, 5]) {
  const { W, H, R } = PHYS, pitch = 2 * R + 0.00002, jit = () => (rand() - 0.5) * 0.000012;
  return rows.flatMap((n, row) => Array.from({ length: n }, (_, k) => ({ x: W * 0.75 + row * pitch * Math.sqrt(3) / 2 + jit(), y: H / 2 + (k - (n - 1) / 2) * pitch + jit() })));
}

/** Nine-ball: the 1 in front, the 9 in the middle. Straight pool: any order. */
export function rackFor(kind: "eight" | "nine" | "straight", rand: () => number = Math.random): Ball[] {
  if (kind === "eight") return rack(rand);
  const nine = kind === "nine", order = shuffled(Array.from({ length: nine ? 7 : 15 }, (_, i) => i + (nine ? 2 : 1)), rand);
  if (nine) { order.unshift(1); order.splice(4, 0, 9); }
  const places = triangle(rand, nine ? [1, 2, 3, 2, 1] : undefined);
  return [makeBall(0, PHYS.W / 4, PHYS.H / 2), ...order.map((id, i) => {
    const b = makeBall(id, places[i].x, places[i].y);
    b.wx = rand() - 0.5; b.wy = rand() - 0.5; b.wz = (rand() - 0.5) * 3; rotateBall(b, 1);  // random facing
    b.wx = b.wy = b.wz = 0;
    return b;
  })];
}

export function rack(rand: () => number = Math.random): Ball[] {
  const { W, H, R } = PHYS, shuffle = <T>(a: T[]): T[] => shuffled(a, rand);
  const solids = shuffle([1, 2, 3, 4, 5, 6, 7]), stripes = shuffle([9, 10, 11, 12, 13, 14, 15]);
  const corners = shuffle([solids.pop()!, stripes.pop()!]), rest = shuffle([...solids, ...stripes]);
  const balls = [makeBall(0, W / 4, H / 2)], pitch = 2 * R + 0.00002;
  let n = 0;
  for (let row = 0; row < 5; row++) for (let k = 0; k <= row; k++, n++) {
    const id = n === 4 ? 8 : n === 10 ? corners[0] : n === 14 ? corners[1] : rest.pop()!;
    const jit = () => (rand() - 0.5) * 0.000012;
    const b = makeBall(id, W * 0.75 + row * pitch * Math.sqrt(3) / 2 + jit(), H / 2 + (k - row / 2) * pitch + jit());
    b.wx = rand() - 0.5; b.wy = rand() - 0.5; b.wz = (rand() - 0.5) * 3; rotateBall(b, 1);  // random facing
    b.wx = b.wy = b.wz = 0;
    balls.push(b);
  }
  return balls;
}
