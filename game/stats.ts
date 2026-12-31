/* Your record. Wins, shots and streaks count games against the computer. */
import type { Level } from "./ai";
import type { Kind, Outcome } from "./rules";

export interface Stats {
  seconds: number;                                      // at the table, in any mode
  levels: Record<Level, { won: number; lost: number }>;
  games: Record<Kind, { won: number; lost: number }>;
  twoPlayer: number;                                    // finished games
  streak: number; bestStreak: number;
  shots: number; potShots: number; balls: number; fouls: number;
  run: number; bestRun: number;                         // balls potted in one visit
  fastestWin: number | null;                            // seconds
}

export const emptyStats = (): Stats => ({
  seconds: 0, levels: { easy: { won: 0, lost: 0 }, medium: { won: 0, lost: 0 }, hard: { won: 0, lost: 0 } }, twoPlayer: 0,
  games: { eight: { won: 0, lost: 0 }, nine: { won: 0, lost: 0 }, straight: { won: 0, lost: 0 } },
  streak: 0, bestStreak: 0, shots: 0, potShots: 0, balls: 0, fouls: 0, run: 0, bestRun: 0, fastestWin: null,
});

/** One of your shots, once the balls have stopped. */
export function recordShot(s: Stats, r: Outcome) {
  s.shots++;
  if (r.made) s.potShots++;
  if (r.foul) s.fouls++;
  s.balls += r.made;
  s.run += r.made;
  s.bestRun = Math.max(s.bestRun, s.run);
  if (r.state.turn !== 0 || r.winner !== null) s.run = 0;
}

export function recordGame(s: Stats, level: Level, won: boolean, seconds: number, kind: Kind = "eight") {
  s.games[kind][won ? "won" : "lost"]++;
  s.levels[level][won ? "won" : "lost"]++;
  s.streak = won ? s.streak + 1 : 0;
  s.bestStreak = Math.max(s.bestStreak, s.streak);
  if (won) s.fastestWin = Math.min(s.fastestWin ?? Infinity, seconds);
  s.run = 0;
}

/** How many times winning has lengthened your aiming line: once for every 5 games won against the computer. Losing does not shorten it. */
export const LONGER = 5;
export const wins = (s: Stats) => Object.values(s.levels).reduce((n, l) => n + l.won, 0);
export const longer = (s: Stats) => Math.floor(wins(s) / LONGER);

/** Whole percent, or null with nothing to divide by. */
export const percent = (part: number, whole: number) => (whole ? Math.round((100 * part) / whole) : null);

export function duration(seconds: number): string {
  const s = Math.floor(seconds), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return h ? `${h} h ${m} min` : m ? `${m} min ${s % 60} s` : `${s} s`;
}
