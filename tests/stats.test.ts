import { describe, expect, it } from "vitest";
import type { ShotEvent } from "../game/physics";
import { judge, type State } from "../game/rules";
import { duration, emptyStats, longer, percent, recordGame, recordShot } from "../game/stats";

const hit = (b: number): ShotEvent => ({ type: "ball", a: 0, b, v: 1, x: 0, y: 0 });
const pot = (a: number, pocket = 0): ShotEvent => ({ type: "pot", a, pocket, v: 1, x: 0, y: 0, vx: 0, vy: 0 });
const solids: State = { turn: 0, groups: ["solids", "stripes"], breaking: false }, full = [...Array(16).keys()];

describe("stats", () => {
  it("counts your own potted balls, runs and fouls", () => {
    const s = emptyStats(), call = { pocket: 0, bankEight: false };
    recordShot(s, judge(solids, [hit(1), pot(1), pot(2)], full, call));
    recordShot(s, judge(solids, [hit(3), pot(3), pot(4, 5), pot(9)], full, call));   // 4 in the wrong pocket, 9 not yours
    recordShot(s, judge(solids, [hit(5), pot(5), pot(0)], full, call));              // a foul ends the run and counts nothing
    expect(s).toMatchObject({ shots: 3, potShots: 2, balls: 3, fouls: 1, bestRun: 3, run: 0 });
  });

  it("keeps wins, streaks and the fastest win", () => {
    const s = emptyStats();
    recordGame(s, "easy", true, 300); recordGame(s, "hard", true, 200); recordGame(s, "hard", false, 50);
    expect(s).toMatchObject({ streak: 0, bestStreak: 2, fastestWin: 200, levels: { easy: { won: 1, lost: 0 }, hard: { won: 1, lost: 1 } } });
  });

  it("lengthens the aiming line for every 5 wins, in a row or not, and never shortens it", () => {
    const s = emptyStats(), seen: number[] = []; for (let i = 0; i < 16; i++) { recordGame(s, i % 2 ? "easy" : "hard", true, 300); recordGame(s, "easy", false, 300); seen.push(longer(s)); }
    expect(seen).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3]);
  });

  it("formats figures", () => {
    expect([percent(1, 3), percent(0, 0)]).toEqual([33, null]);
    expect([duration(42.9), duration(125), duration(7500)]).toEqual(["42 s", "2 min 5 s", "2 h 5 min"]);
  });
});
