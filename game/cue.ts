/* What a cue looks like, and how to draw one. */
export type Pattern = "points" | "rings" | "plain";
export interface CueLook { shaft: string; butt: string; wrap: string; accent: string; tip: string; pattern: Pattern }

export const CUES: Record<string, CueLook> = {
  House: { shaft: "#e6c48c", butt: "#8c1f1a", wrap: "#26262c", accent: "#e3b95c", tip: "#5a9fd0", pattern: "plain" },
  Midnight: { shaft: "#d9c7a4", butt: "#14264f", wrap: "#0d0d12", accent: "#b9c7d6", tip: "#3b7fc4", pattern: "points" },
  Carbon: { shaft: "#25272b", butt: "#101114", wrap: "#2f3238", accent: "#e23b2e", tip: "#c9372c", pattern: "rings" },
  Emerald: { shaft: "#e9cf9e", butt: "#0f4a33", wrap: "#efe6d2", accent: "#e8c56a", tip: "#2f8f63", pattern: "points" },
  Royal: { shaft: "#ecd6ab", butt: "#43185e", wrap: "#19121f", accent: "#ffd166", tip: "#7a45a8", pattern: "rings" },
  Ivory: { shaft: "#f0dfba", butt: "#efe8d8", wrap: "#6b4a2c", accent: "#1c1c1f", tip: "#5a9fd0", pattern: "points" },
  Walnut: { shaft: "#e2bf88", butt: "#4a2a16", wrap: "#1d1511", accent: "#d8b27a", tip: "#5a9fd0", pattern: "points" },
  Rosewood: { shaft: "#e8cb98", butt: "#5a1a1c", wrap: "#e9dcc4", accent: "#c98f5a", tip: "#2f8f63", pattern: "rings" },
  Sapphire: { shaft: "#e6d6b4", butt: "#0f3fa8", wrap: "#dfe6f2", accent: "#f4f7ff", tip: "#2a6fd6", pattern: "points" },
  Crimson: { shaft: "#1c1c20", butt: "#a3101c", wrap: "#141416", accent: "#f2f2f2", tip: "#c9372c", pattern: "rings" },
  Midas: { shaft: "#f0d9a2", butt: "#a8781c", wrap: "#2a1d0c", accent: "#fff0b8", tip: "#2b2b2e", pattern: "points" },
  Copper: { shaft: "#dcb98a", butt: "#8a4a26", wrap: "#1b2a2c", accent: "#3fb0a0", tip: "#3b7fc4", pattern: "rings" },
  Arctic: { shaft: "#f2f4f6", butt: "#a9d3ea", wrap: "#f4f8fb", accent: "#2d6f9c", tip: "#5a9fd0", pattern: "rings" },
  Viper: { shaft: "#16181a", butt: "#143c1c", wrap: "#0c0f0c", accent: "#7dff3a", tip: "#2f8f63", pattern: "points" },
  Sunset: { shaft: "#efd2a0", butt: "#d9531e", wrap: "#3a1238", accent: "#ffc93c", tip: "#c9372c", pattern: "points" },
  Blossom: { shaft: "#f6e6d6", butt: "#e58fb0", wrap: "#fff3f6", accent: "#b03a68", tip: "#e58fb0", pattern: "points" },
  Toxic: { shaft: "#23262a", butt: "#5b1f8a", wrap: "#15171a", accent: "#c6ff2e", tip: "#7a45a8", pattern: "rings" },
  Ghost: { shaft: "#f4f1ea", butt: "#d9dadd", wrap: "#8d9299", accent: "#ffffff", tip: "#9aa0a8", pattern: "plain" },
};
export const PATTERNS: Pattern[] = ["points", "rings", "plain"];

/** Mix a #rrggbb colour towards white (k > 0) or black (k < 0). */
function tone(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16), to = k > 0 ? 255 : 0, a = Math.abs(k);
  return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((c) => Math.round(c + (to - c) * a)).join(" ")})`;
}

/** Draw along +x from the tip at the origin: length L, half-widths a at the tip and z at the butt. */
export function paintCue(x: CanvasRenderingContext2D, look: CueLook, L: number, a: number, z: number) {
  const w = (t: number) => a + (z - a) * t;
  const fill = (color: string, t: number) => {
    const g = x.createLinearGradient(0, -w(t), 0, w(t));
    g.addColorStop(0, tone(color, -0.12)); g.addColorStop(0.33, tone(color, 0.42)); g.addColorStop(0.6, color); g.addColorStop(1, tone(color, -0.6));
    x.fillStyle = g;
  };
  const part = (t0: number, t1: number, color: string) => {
    fill(color, t1);
    x.beginPath(); x.moveTo(t0 * L, -w(t0)); x.lineTo(t1 * L, -w(t1)); x.lineTo(t1 * L, w(t1)); x.lineTo(t0 * L, w(t0)); x.fill();
  };
  part(0, 0.008, look.tip); part(0.008, 0.026, "#f4efe0"); part(0.026, 0.53, look.shaft); part(0.53, 0.542, look.accent);
  part(0.542, 0.70, look.butt);
  if (look.pattern === "points") {
    for (const [side, reach] of [[-0.55, 0.13], [0.55, 0.13], [0, 0.15]]) {   // spliced points running up from the wrap
      fill(look.accent, 0.7);
      x.beginPath(); x.moveTo((0.70 - reach) * L, side * w(0.6)); x.lineTo(0.70 * L, (side - 0.3) * w(0.7)); x.lineTo(0.70 * L, (side + 0.3) * w(0.7)); x.fill();
    }
  } else if (look.pattern === "rings") for (const t of [0.57, 0.585, 0.655, 0.67]) part(t, t + 0.006, look.accent);
  part(0.70, 0.71, look.accent); part(0.71, 0.88, look.wrap); part(0.88, 0.89, look.accent);
  part(0.89, 0.985, look.butt);
  if (look.pattern === "rings") for (const t of [0.925, 0.94]) part(t, t + 0.006, look.accent);
  part(0.985, 1, "#1c1c1e");
}

/** The paint of a cue laid out flat, w pixels all the way round it: its colours alone, which are lit where it is drawn. */
export function cuePaint(look: CueLook, L = 2048, w = 64): HTMLCanvasElement {
  const c = document.createElement("canvas"), x = c.getContext("2d")!; c.width = L; c.height = w;
  const part = (t0: number, t1: number, color: string) => { x.fillStyle = color; x.fillRect(t0 * L, 0, (t1 - t0) * L + 1, w); };
  const grain = (t0: number, t1: number, much: number) => { for (let i = 0; i < 90; i++) { const q = (k: number) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); }, long = 0.05 + 0.25 * q(1), at = t0 + (t1 - t0 - long) * q(2); if (at < t0) continue; x.fillStyle = `rgb(${q(3) < 0.7 ? "40 18 6" : "255 236 200"} / ${much * q(4)})`; x.fillRect(at * L, q(5) * w, long * L, 1 + 1.5 * q(6)); } };
  part(0, 0.008, look.tip); part(0.008, 0.026, "#f4efe0"); part(0.026, 0.53, look.shaft); grain(0.026, 0.53, 0.16); part(0.53, 0.542, look.accent); part(0.542, 0.70, look.butt);
  if (look.pattern === "points") {
    for (let i = 0; i < 4; i++) for (const [spread, color] of [[1, look.accent], [0.62, look.butt], [0.34, look.accent]] as const) {      // four spliced points, inlaid
      const y = (i + 0.5) * w / 4, half = w / 8 * 0.86 * spread; x.fillStyle = color; x.beginPath(); x.moveTo((0.70 - (i % 2 ? 0.13 : 0.15) * (0.4 + 0.6 * spread)) * L, y); x.lineTo(0.70 * L, y - half); x.lineTo(0.70 * L, y + half); x.fill();
    }
  } else if (look.pattern === "rings") for (const t of [0.57, 0.585, 0.655, 0.67]) part(t, t + 0.006, look.accent);
  part(0.89, 0.985, look.butt); if (look.pattern === "rings") for (const t of [0.925, 0.94]) part(t, t + 0.006, look.accent);
  grain(0.542, 0.70, 0.10); grain(0.89, 0.985, 0.10);
  part(0.70, 0.71, look.accent); part(0.71, 0.88, look.wrap); part(0.88, 0.89, look.accent); part(0.985, 1, "#1c1c1e");
  return c;
}
/** Put that paint in the texture bound to the active unit. */
export function loadPaint(gl: WebGL2RenderingContext, look: CueLook) {
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cuePaint(look)); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
}

/** A picture of the cue, lying flat or standing with its tip up. */
export function cuePicture(look: CueLook, length: number, width: number, upright = false): string {
  const c = document.createElement("canvas"), x = c.getContext("2d")!;
  c.width = upright ? width : length; c.height = upright ? length : width;
  if (upright) { x.translate(width / 2, 0); x.rotate(Math.PI / 2); x.scale(1, -1); } else x.translate(0, width / 2);
  paintCue(x, look, length, width * 0.2, width * 0.48);
  return c.toDataURL();
}
