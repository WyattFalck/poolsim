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

/** A picture of the cue, lying flat or standing with its tip up. */
export function cuePicture(look: CueLook, length: number, width: number, upright = false): string {
  const c = document.createElement("canvas"), x = c.getContext("2d")!;
  c.width = upright ? width : length; c.height = upright ? length : width;
  if (upright) { x.translate(width / 2, 0); x.rotate(Math.PI / 2); x.scale(1, -1); } else x.translate(0, width / 2);
  paintCue(x, look, length, width * 0.2, width * 0.48);
  return c.toDataURL();
}
