/* Choices and statistics, kept in this browser. */
import { CUES, PATTERNS, type CueLook } from "./cue";
import { isBallSet, type BallSet } from "./balls";
import { isTable, type TableStyle } from "./tables";
import type { Quality } from "./eye";
import type { Kind } from "./rules";
import { emptyStats, type Stats } from "./stats";

export interface Look { game: Kind; table: TableStyle; balls: BallSet; cue: CueLook; graphics: Quality }

function read(key: string): Record<string, unknown> {
  try { const v: unknown = JSON.parse(localStorage.getItem(key) ?? "{}"); return v && typeof v === "object" ? (v as Record<string, unknown>) : {}; }
  catch { return {}; }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private window or full: play on without saving */ }
}

export function loadLook(): Look {
  const saved = read("poolsim.look"), cue = { ...CUES.House }, given = (saved.cue ?? {}) as Partial<CueLook>;
  for (const k of ["shaft", "butt", "wrap", "accent", "tip"] as const) if (/^#[0-9a-f]{6}$/i.test(String(given[k]))) cue[k] = given[k]!;
  if (PATTERNS.includes(given.pattern!)) cue.pattern = given.pattern!;
  const game = (["eight", "nine", "straight"] as const).find((k) => k === saved.game) ?? "eight";
  return { game, table: isTable(saved.table) ? saved.table : "blue", balls: isBallSet(saved.balls) ? saved.balls : "black", cue, graphics: (["best", "fast"] as const).find((k) => k === saved.graphics) ?? "auto" };
}
export const saveLook = (look: Look) => write("poolsim.look", look);

export function loadStats(): Stats {
  const saved = read("poolsim.stats") as Partial<Stats>, s = emptyStats();
  const levels = { ...s.levels, ...saved.levels }, sum = (k: "won" | "lost") => Object.values(levels).reduce((n, l) => n + l[k], 0);
  // Records from before there were other games are all eight-ball.
  return { ...s, ...saved, levels, games: saved.games ? { ...s.games, ...saved.games } : { ...s.games, eight: { won: sum("won"), lost: sum("lost") } } };
}
export const saveStats = (stats: Stats) => write("poolsim.stats", stats);
