/* The cord nets in the pockets, drawn live so they can swing when a ball lands. */
import { PHYS, POCKETS } from "./physics";
import type { Net } from "./pockets";

const CORDS = 12, TWIST = 3, STEPS = 12;
/** Radius of the hole in the table picture, metres. */
export const holeRadius = (pocket: number) => (POCKETS[pocket].side ? 0.056 : 0.066);

/** Paint one net on its own canvas, `scale` pixels to the metre, centred. */
export function paintNet(x: CanvasRenderingContext2D, pocket: number, net: Net, scale: number) {
  const size = holeRadius(pocket), half = Math.ceil(size * scale) + 2, p = POCKETS[pocket];
  x.canvas.width = x.canvas.height = half * 2;
  x.translate(half, half); x.scale(scale, scale);
  x.beginPath(); x.arc(0, 0, size, 0, 7); x.clip();

  // The lamps hang over the middle, so the far wall of the pocket is lit and the near one is in shade.
  const lx = PHYS.W * (p.x < PHYS.W * 0.34 ? 0.18 : p.x < PHYS.W * 0.66 ? 0.5 : 0.82) - p.x, ly = PHYS.H / 2 - p.y, l = Math.hypot(lx, ly), ux = lx / l, uy = ly / l;
  const back = x.createRadialGradient(-ux * size * 0.35, -uy * size * 0.35, 0, 0, 0, size);
  back.addColorStop(0, "#0a0705"); back.addColorStop(0.55, "#1a120b"); back.addColorStop(1, "#080504");
  x.fillStyle = back; x.fillRect(-size, -size, size * 2, size * 2);

  /** A point on the net: t is 0 at the bottom and 1 at the rim, which stays put. */
  const at = (turn: number, t: number) => {
    const r = size * Math.pow(Math.sin((t * Math.PI) / 2), 1 + net.z * 22), loose = 1 - t * t, a = turn * 2 * Math.PI;
    return [Math.cos(a) * r + net.x * loose, Math.sin(a) * r + net.y * loose, Math.cos(a) * ux + Math.sin(a) * uy] as const;
  };
  const bend = (t: number) => (Math.pow(t, 0.85) * TWIST) / CORDS;
  const light = (toLamp: number, t: number) => (0.16 + 0.84 * Math.pow(t, 0.9)) * (0.62 - 0.38 * toLamp);
  const rope = (k: number) => `rgb(${Math.round(238 * k)},${Math.round(214 * k)},${Math.round(170 * k)})`;
  x.lineCap = "round";
  // First the shadow each cord throws on the pocket behind it, then the cord, then its lit top.
  for (const pass of [0, 1, 2]) for (const way of [1, -1]) for (let i = 0; i < CORDS; i++) for (let j = 0; j < STEPS; j++) {
    const t0 = 0.05 + (0.95 * j) / STEPS, t1 = 0.05 + (0.95 * (j + 1)) / STEPS;
    const [ax, ay, a] = at(i / CORDS + way * bend(t0), t0), [bx, by] = at(i / CORDS + way * bend(t1), t1), thick = 0.0022 + 0.0016 * t1;
    const off = pass === 0 ? 0.0032 : pass === 2 ? -0.0005 : 0, k = light(a, t0) * (way > 0 ? 1 : 0.8);
    x.strokeStyle = pass === 0 ? "rgba(0,0,0,.6)" : rope(pass === 1 ? k * 0.62 : k);
    x.lineWidth = pass === 0 ? thick * 1.2 : pass === 1 ? thick : thick * 0.42;
    x.beginPath(); x.moveTo(ax - ux * off, ay - uy * off); x.lineTo(bx - ux * off, by - uy * off); x.stroke();
  }
  for (let n = 1; n < TWIST * 2; n++) for (let i = 0; i < CORDS; i++) {      // knots where the cords cross
    const t = Math.pow(n / (TWIST * 2), 1 / 0.85), [kx, ky, a] = at((i + (n % 2) / 2) / CORDS, t);
    x.fillStyle = rope(light(a, t) * 0.92); x.beginPath(); x.arc(kx, ky, 0.0017 + 0.0014 * t, 0, 7); x.fill();
  }
  const [cx, cy] = at(0, 0), knot = x.createRadialGradient(cx, cy, 0, cx, cy, 0.0075);
  knot.addColorStop(0, "#5a4c38"); knot.addColorStop(1, "#1c150e");
  x.fillStyle = knot; x.beginPath(); x.arc(cx, cy, 0.0068, 0, 7); x.fill();

  // Depth: darker towards the bottom, under the rim, and most of all under the rim nearest the lamps.
  const shade = (g: CanvasGradient, stops: [number, number][]) => { for (const [k, a] of stops) g.addColorStop(k, `rgba(3,1,0,${a})`); x.fillStyle = g; x.fillRect(-size, -size, size * 2, size * 2); };
  shade(x.createRadialGradient(net.x, net.y, 0, net.x, net.y, size * 0.75), [[0, 0.55], [0.5, 0.25], [1, 0]]);
  shade(x.createRadialGradient(-ux * size * 0.14, -uy * size * 0.14, size * 0.70, -ux * size * 0.14, -uy * size * 0.14, size * 1.14), [[0, 0], [0.6, 0.45], [1, 0.92]]);
}
