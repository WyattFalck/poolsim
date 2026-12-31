/* Ball sets. Each paints one point of a ball, given in the ball's own axes, so any
 * pattern rolls with it. Colours are reflectance in linear light. */
type RGB = readonly [number, number, number];
/** What a set fills in for a point: colour, then how metallic (-1 is matt) and how self-lit it is. */
export type Paint = [r: number, g: number, b: number, metal: number, glow: number];
/** px is the size of a screen pixel on a ball of radius 1, for smooth edges. */
type Painter = (id: number, x: number, y: number, z: number, px: number, out: Paint) => void;
interface SetInfo { name: string; groups: [string, string]; paint: Painter; numbered?: boolean }

const IVORY: RGB = [0.84, 0.80, 0.68], EBONY: RGB = [0.007, 0.007, 0.008];
const HUES: RGB[] = [EBONY, [0.90, 0.48, 0.012], [0.012, 0.05, 0.42], [0.62, 0.018, 0.012], [0.10, 0.02, 0.25], [0.86, 0.17, 0.012], [0.008, 0.19, 0.055], [0.21, 0.012, 0.018]];
const BRIGHT: RGB[] = [EBONY, HUES[1], [0.015, 0.11, 0.75], HUES[3], [0.25, 0.045, 0.62], HUES[5], [0.01, 0.30, 0.085], [0.42, 0.02, 0.045]];
const hue = (list: RGB[], id: number) => list[id > 8 ? id - 8 : id];

const sat = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const fill = (o: Paint, c: RGB, k = 1) => { o[0] = c[0] * k; o[1] = c[1] * k; o[2] = c[2] * k; };
const over = (o: Paint, c: RGB, t: number, k = 1) => {
  if (t <= 0) return;
  o[0] += (c[0] * k - o[0]) * t; o[1] += (c[1] * k - o[1]) * t; o[2] += (c[2] * k - o[2]) * t;
};

/* Smooth 3D noise, 0 to 1 */
const GRAIN = Float32Array.from({ length: 4096 }, (_, i) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); });
const lattice = (x: number, y: number, z: number) => GRAIN[(x * 73 + y * 179 + z * 283) & 4095];
function noise(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  let u = x - i, v = y - j, w = z - k;
  u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); w *= w * (3 - 2 * w);
  const row = (b: number, c: number) => { const a = lattice(i, b, c); return a + (lattice(i + 1, b, c) - a) * u; };
  const near = row(j, k), far = row(j, k + 1);
  const p = near + (row(j + 1, k) - near) * v, q = far + (row(j + 1, k + 1) - far) * v;
  return p + (q - p) * w;
}

/* Drawings pressed into the ball at both ends of its x axis: numbers and faces */
const SIZE = 96;
let decals: Record<string, Float32Array> = {};
/** Forget drawn numbers, once the web font has loaded. */
export const resetDecals = () => { decals = {}; };
function decal(key: string, draw: (x: CanvasRenderingContext2D) => void): Float32Array {
  if (decals[key]) return decals[key];
  const x = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  x.canvas.width = x.canvas.height = SIZE; x.translate(SIZE / 2, SIZE / 2); x.scale(SIZE / 2, SIZE / 2); x.lineCap = "round";
  draw(x);
  const d = x.getImageData(0, 0, SIZE, SIZE).data;
  return (decals[key] = Float32Array.from({ length: SIZE * SIZE }, (_, i) => d[i * 4 + 3] / 255));
}
function press(a: Float32Array, x: number, y: number, z: number, radius: number): number {
  const u = ((x < 0 ? -y : y) / radius + 1) * SIZE / 2 - 0.5, v = (z / radius + 1) * SIZE / 2 - 0.5, i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= SIZE - 1 || j >= SIZE - 1) return 0;
  const f = u - i, g = v - j, k = j * SIZE + i;
  return (a[k] * (1 - f) + a[k + 1] * f) * (1 - g) + (a[k + SIZE] * (1 - f) + a[k + SIZE + 1] * f) * g;
}
const digits = (id: number) => decal("n" + id, (x) => {
  x.font = `800 ${id > 9 ? 1.25 : 1.5}px "Barlow Semi Condensed", Arial, sans-serif`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(String(id), 0, 0.1);
  if (id === 6 || id === 9) x.fillRect(-0.34, 0.64, 0.68, 0.12);
});
function number(id: number, x: number, y: number, z: number, px: number, o: Paint, disk: RGB = IVORY, ink: RGB = EBONY) {
  const t = sat((Math.abs(x) - 0.88) / (0.475 * px) + 0.5);
  if (!t) return;
  over(o, disk, t); over(o, ink, t * press(digits(id), x, y, z, 0.475)); o[3] *= 1 - t; o[4] *= 1 - t;
}
const cap = (z: number, px: number, band = 0.56) => sat((Math.abs(z) - band) / (0.83 * px) + 0.5);

/** Cue ball and 8, the same in every set so nobody has to guess. */
const common = (paint: Painter): Painter => (id, x, y, z, px, o) => {
  o[3] = o[4] = 0;
  if (id === 0) {                                        // small dots make its spin visible
    fill(o, IVORY); over(o, [0.5, 0.02, 0.02], sat((Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) - 0.985) / (0.17 * px) + 0.5));
  } else if (id === 8) { fill(o, EBONY); number(8, x, y, z, px, o); }
  else paint(id, x, y, z, px, o);
};

const numbered = (colors: RGB[], body: RGB, disk: RGB, ink: RGB): Painter => (id, x, y, z, px, o) => {
  fill(o, hue(colors, id));
  if (id > 8) over(o, body, cap(z, px));
  number(id, x, y, z, px, o, disk, ink);
};

const face = (happy: boolean) => decal(happy ? "happy" : "angry", (x) => {
  const dot = (a: number, b: number, w: number, h: number) => { x.beginPath(); x.ellipse(a, b, w, h, 0, 0, 7); x.fill(); };
  const stroke = (w: number, path: () => void) => { x.lineWidth = w; x.beginPath(); path(); x.stroke(); };
  if (happy) { dot(-0.32, -0.25, 0.12, 0.2); dot(0.32, -0.25, 0.12, 0.2); stroke(0.13, () => x.arc(0, 0.02, 0.58, 0.35, Math.PI - 0.35)); }
  else {
    dot(-0.32, -0.12, 0.12, 0.15); dot(0.32, -0.12, 0.12, 0.15); stroke(0.12, () => x.arc(0, 0.78, 0.45, Math.PI + 0.5, -0.5));
    stroke(0.13, () => { x.moveTo(-0.56, -0.5); x.lineTo(-0.14, -0.3); x.moveTo(0.56, -0.5); x.lineTo(0.14, -0.3); });
  }
});

/** Crater centres and sizes, fixed for each moon. */
const CRATERS = Array.from({ length: 16 }, (_, id) => Array.from({ length: 13 }, (_, i) => {
  const a = GRAIN[id * 40 + i * 3] * 2 * Math.PI, z = GRAIN[id * 40 + i * 3 + 1] * 2 - 1, r = Math.sqrt(1 - z * z);
  return [r * Math.cos(a), r * Math.sin(a), z, 0.10 + 0.24 * GRAIN[id * 40 + i * 3 + 2] ** 2] as const;
}));

const marble: Painter = (id, x, y, z, px, o) => {
  const n = noise(x * 2.2 + id * 7, y * 2.2, z * 2.2), vein = Math.abs(Math.sin(5 * x + 3 * y + 9 * n + id));
  const line = sat(1 - vein * 5) * 0.8, cloud = 0.55 + 0.8 * noise(x * 4 + 9, y * 4 + id, z * 4);
  fill(o, hue(BRIGHT, id), cloud); over(o, IVORY, line);
  if (id > 8) { const t = cap(z, px); over(o, [0.74, 0.73, 0.70], t, 0.8 + 0.3 * cloud * (1 - line)); over(o, [0.16, 0.16, 0.18], t * line); }
  number(id, x, y, z, px, o);
};
const neon: Painter = (id, x, y, z, px, o) => {
  const c = hue([EBONY, [1, 0.75, 0.02], [0.02, 0.35, 1], [1, 0.03, 0.08], [0.5, 0.06, 1], [1, 0.28, 0.01], [0.03, 0.95, 0.15], [1, 0.05, 0.5]], id);
  if (id < 8) { fill(o, c); o[4] = 0.55; number(id, x, y, z, px, o, EBONY, c); return; }
  fill(o, EBONY);
  const d = Math.min(Math.abs(Math.abs(z) - 0.52), Math.abs(Math.abs(x) - 0.88) * 1.4), t = Math.max(sat((0.05 - d) / px + 0.5), 0.3 * Math.exp(-d * 9));
  const ink = Math.abs(x) > 0.88 ? press(digits(id), x, y, z, 0.475) : 0;
  over(o, c, Math.max(t, ink)); o[4] = 0.75 * Math.max(t, ink);
};
const metals: Painter = (id, x, y, z, px, o) => {
  fill(o, id < 8 ? [1.0, 0.50, 0.07] : [0.72, 0.75, 0.80], 0.94 + 0.12 * noise(x * 3, y * 3, z * 40)); o[3] = 1;
  number(id, x, y, z, px, o, EBONY, id < 8 ? [0.95, 0.62, 0.2] : [0.8, 0.82, 0.86]);
};
const candy: Painter = (id, x, y, z, px, o) => {
  const c = hue([EBONY, [0.95, 0.62, 0.05], [0.10, 0.42, 0.90], [0.90, 0.05, 0.09], [0.52, 0.16, 0.80], [0.95, 0.27, 0.03], [0.12, 0.66, 0.16], [0.95, 0.20, 0.45]], id);
  if (id < 8) { fill(o, c, 0.9 + 0.2 * noise(x * 6, y * 6, z * 6)); return; }
  const r = Math.hypot(x, y), a = Math.sin(5 * Math.atan2(y, x) + 5 * Math.abs(z));
  fill(o, [0.86, 0.84, 0.80]); over(o, c, sat(a * r / (5 * px) + 0.5));
};
const eyes: Painter = (id, x, y, z, px, o) => {
  const a = Math.abs(x), r = Math.hypot(y, z), rays = noise(Math.atan2(z, y) * 9 + 40, r * 5, id);
  if (id < 8) {
    const vein = sat(1 - Math.abs(noise(x * 5 + id, y * 5, z * 5) - 0.5) * 22) * sat(1.1 - a);
    fill(o, [0.80, 0.70, 0.64]); over(o, [0.55, 0.03, 0.03], 0.75 * vein);
    if (x === 0 || a < 0.7) return;
    over(o, EBONY, sat((0.60 - r) / px + 0.5)); over(o, hue([EBONY, [0.55, 0.30, 0.04], [0.04, 0.25, 0.70], [0.42, 0.10, 0.03], [0.30, 0.12, 0.60], [0.70, 0.30, 0.03], [0.05, 0.42, 0.12], [0.06, 0.45, 0.50]], id), sat((0.55 - r) / px + 0.5), 0.5 + 0.9 * rays);
    over(o, EBONY, sat((0.27 - r) / px + 0.5));
  } else {
    fill(o, [0.42, 0.62, 0.03], 0.45 + 0.75 * rays); over(o, [0.03, 0.10, 0.02], sat((r - 0.8) * 4));
    over(o, [0.95, 0.50, 0.02], 0.8 * sat((0.42 - r) * 4) * +(a > 0.5));
    if (a > 0.5) over(o, EBONY, sat((0.17 * (1 - (z / 0.72) ** 2) - Math.abs(y)) / px + 0.5));
  }
};
const faces: Painter = (id, x, y, z, _, o) => {
  fill(o, id < 8 ? [0.95, 0.62, 0.02] : [0.72, 0.03, 0.02]);
  if (Math.abs(x) > 0.3) over(o, EBONY, press(face(id < 8), x, y, z, 0.88));
};
const sports: Painter = (id, x, y, z, px, o) => {
  o[3] = -1;
  if (id < 8) {
    fill(o, [0.60, 0.125, 0.012], 0.8 + 0.35 * noise(x * 22, y * 22, z * 22));
    const d = Math.min(Math.abs(y), Math.abs(z), Math.abs(Math.abs(y) - 0.42 - 0.28 * x * x) * 0.9);
    over(o, [0.012, 0.010, 0.010], sat((0.030 - d) / px + 0.5));
  } else {
    fill(o, [0.55, 0.78, 0.03], 0.75 + 0.45 * noise(x * 16, y * 16, z * 16));
    over(o, [0.86, 0.86, 0.80], sat((0.055 - Math.abs(z - 0.95 * (x * x - y * y)) / 1.6) / px + 0.5));
  }
};
const fruit: Painter = (id, x, y, z, px, o) => {
  if (id < 8) {
    const n = noise(x * 5 + id, y * 5, z * 5), a = Math.sin(8 * Math.atan2(y, x) + 5 * (n - 0.5));
    fill(o, [0.13, 0.42, 0.05], 0.8 + 0.4 * n); over(o, [0.008, 0.085, 0.015], sat(a * 2.2 + 0.4)); over(o, [0.5, 0.42, 0.1], sat((Math.abs(z) - 0.985) / (0.17 * px) + 0.5));
  } else {
    fill(o, [0.88, 0.20, 0.004], 0.82 + 0.3 * noise(x * 13, y * 13, z * 13)); o[3] = -0.5;
    over(o, [0.10, 0.25, 0.03], sat((z - 0.955 - 0.02 * Math.sin(5 * Math.atan2(y, x))) / (0.3 * px) + 0.5));
  }
};
const space: Painter = (id, x, y, z, px, o) => {
  if (id < 8) {
    const c = hue([EBONY, [0.85, 0.52, 0.16], [0.03, 0.16, 0.62], [0.62, 0.11, 0.03], [0.32, 0.10, 0.50], [0.80, 0.36, 0.09], [0.04, 0.38, 0.36], [0.70, 0.25, 0.32]], id);
    const n = noise(x * 2.5 + id * 3, y * 2.5, z * 7), t = 0.5 + 0.5 * Math.sin(z * 13 + 3.5 * n + id);
    fill(o, c, 0.45 + 0.75 * n); over(o, [0.86, 0.76, 0.62], 0.5 * t * t);
    const spot = Math.hypot((y - 0.2) * 0.6, z + 0.35);
    if (x > 0) over(o, c, sat((0.15 - spot) / px), 0.3);
  } else {
    const n = noise(x * 4 + id * 5, y * 4, z * 4);
    fill(o, [0.24, 0.22, 0.20], 0.55 + 0.7 * n); o[3] = -1;
    for (const [a, b, c, r] of CRATERS[id]) {
      const d = Math.sqrt(Math.max(0, 2 - 2 * (x * a + y * b + z * c)));
      if (d > r * 1.25) continue;
      if (d < r) fill(o, [0.075, 0.07, 0.065], 0.7 + 0.8 * d / r); else fill(o, [0.40, 0.37, 0.33]);
    }
  }
};

const sets = {
  black: { name: "Black", groups: ["solids", "stripes"], paint: numbered(BRIGHT, EBONY, EBONY, IVORY), numbered: true },
  classic: { name: "Classic", groups: ["solids", "stripes"], paint: numbered(HUES, IVORY, IVORY, EBONY), numbered: true },
  reds: { name: "Reds & yellows", groups: ["reds", "yellows"], paint: (id, _x, _y, _z, _px, o) => fill(o, id < 8 ? [0.60, 0.014, 0.012] : [0.90, 0.52, 0.012]) },
  marble: { name: "Marble", groups: ["solids", "stripes"], paint: marble, numbered: true },
  neon: { name: "Neon", groups: ["glowing balls", "ringed balls"], paint: neon, numbered: true },
  metals: { name: "Gold & silver", groups: ["golds", "silvers"], paint: metals, numbered: true },
  candy: { name: "Candy", groups: ["gumballs", "swirls"], paint: candy },
  eyes: { name: "Eyeballs", groups: ["human eyes", "cat eyes"], paint: eyes },
  faces: { name: "Faces", groups: ["smileys", "grumps"], paint: faces },
  sports: { name: "Sports", groups: ["basketballs", "tennis balls"], paint: sports },
  fruit: { name: "Fruit", groups: ["melons", "oranges"], paint: fruit },
  space: { name: "Space", groups: ["planets", "moons"], paint: space },
} satisfies Record<string, SetInfo>;

export type BallSet = keyof typeof sets;
export const SETS = Object.fromEntries(Object.entries(sets).map(([k, s]) => [k, { ...s, paint: common(s.paint) }])) as Record<BallSet, SetInfo>;
export const isBallSet = (v: unknown): v is BallSet => typeof v === "string" && Object.hasOwn(sets, v);
