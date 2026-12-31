/* The menu's tabs: play, table, cue, balls, statistics. */
import { SETS, type BallSet } from "./balls";
import { CUES, PATTERNS, cuePicture, type CueLook } from "./cue";
import { TARGET, type Kind } from "./rules";
import { BallPainter } from "./render";
import { duration, LONGER, emptyStats, longer, percent, wins, type Stats } from "./stats";
import { TABLES, type TableStyle } from "./tables";
import { saveLook, saveStats, type Look } from "./storage";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const THUMBS = import.meta.glob<string>("./assets/tables/thumbs/*.jpg", { eager: true, query: "?url", import: "default" });
const GAMES: Record<Kind, string> = { eight: "8-ball", nine: "9-ball", straight: "Straight pool" };
const RULES: Record<Kind, [string, string][]> = {
  eight: [["Easy", "Pot the 8 ball last, any pocket"], ["Medium", "Call the pocket on every shot"], ["Hard", "Call every pocket, and bank the 8 ball"]],
  nine: [["Hit", "The lowest ball on the table first"], ["Pot", "Any ball counts after a good hit"], ["Win", "Pot the 9 ball, even early"]],
  straight: [["Call", "A pocket for every shot, any ball"], ["Score", "A point a ball, lose one for a foul"], ["Win", `First to ${TARGET} points`]],
};
const COLORS = ["shaft", "butt", "wrap", "accent", "tip"] as const;

export function createMenu(look: Look, stats: Stats, lookChanged: () => void) {
  /* Tabs */
  const tabs = [...document.querySelectorAll<HTMLButtonElement>("[role=tab]")];
  function show(tab: HTMLButtonElement) {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on)); t.tabIndex = on ? 0 : -1;
      $(t.getAttribute("aria-controls")!).hidden = !on;
    }
    if (tab.id === "tab-stats") drawStats();
  }
  tabs.forEach((t, i) => {
    t.onclick = () => show(t);
    t.onkeydown = (e) => {
      const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!step) return;
      const next = tabs[(i + step + tabs.length) % tabs.length];
      show(next); next.focus();
    };
  });

  /* Cue and balls */
  const same = (a: CueLook, b: CueLook) => a.pattern === b.pattern && COLORS.every((k) => a[k].toLowerCase() === b[k].toLowerCase());
  $("presets").innerHTML = Object.entries(CUES).map(([name, cue]) =>
    `<button data-cue="${name}"><img src="${cuePicture(cue, 260, 18)}" alt="">${name}</button>`).join("");
  $("patterns").innerHTML = PATTERNS.map((p) => `<button data-pattern="${p}">${p[0].toUpperCase() + p.slice(1)}</button>`).join("");
  $("sets").innerHTML = Object.entries(SETS).map(([k, s]) => `<button data-balls="${k}"><span></span>${s.name}</button>`).join("");
  $("games").innerHTML = Object.entries(GAMES).map(([k, name]) => `<button data-game="${k}">${name}</button>`).join("");
  $("tables").innerHTML = Object.entries(TABLES).map(([k, t]) => `<button data-table="${k}"><img src="${THUMBS[`./assets/tables/thumbs/${k}.jpg`]}" alt="">${t.name}<small>${t.note}</small></button>`).join("");
  function drawLook() {
    $<HTMLImageElement>("cue-preview").src = cuePicture(look.cue, 1200, 44);
    for (const k of COLORS) $<HTMLInputElement>("cue-" + k).value = look.cue[k];
    const press = (key: string, on: (v: string) => boolean) => {
      for (const b of document.querySelectorAll<HTMLElement>(`[data-${key}]`)) b.setAttribute("aria-pressed", String(on(b.dataset[key]!)));
    };
    press("game", (v) => v === look.game);
    $("rules").innerHTML = RULES[look.game].map(([k, v]) => `<li><b>${k}</b> ${v}</li>`).join("");
    press("cue", (v) => same(CUES[v], look.cue)); press("pattern", (v) => v === look.cue.pattern); press("balls", (v) => v === look.balls); press("table", (v) => v === look.table); press("graphics", (v) => v === look.graphics);
  }
  function drawSets() {
    for (const b of document.querySelectorAll<HTMLElement>("[data-balls]"))
      b.querySelector("span")!.innerHTML = [2, 5, 11, 14].map((i) => `<img src="${BallPainter.icon(i, 28, b.dataset.balls as BallSet)}" alt="">`).join("");
  }
  const changed = () => { saveLook(look); drawLook(); lookChanged(); };
  for (const b of document.querySelectorAll<HTMLElement>("[data-cue]")) b.onclick = () => { look.cue = { ...CUES[b.dataset.cue!] }; changed(); };
  for (const b of document.querySelectorAll<HTMLElement>("[data-pattern]")) b.onclick = () => { look.cue.pattern = b.dataset.pattern as CueLook["pattern"]; changed(); };
  for (const b of document.querySelectorAll<HTMLElement>("[data-balls]")) b.onclick = () => { look.balls = b.dataset.balls as BallSet; changed(); };
  for (const b of document.querySelectorAll<HTMLElement>("[data-game]")) b.onclick = () => { look.game = b.dataset.game as Kind; changed(); };
  for (const b of document.querySelectorAll<HTMLElement>("[data-table]")) b.onclick = () => { look.table = b.dataset.table as TableStyle; changed(); };
  for (const b of document.querySelectorAll<HTMLElement>("[data-graphics]")) b.onclick = () => { look.graphics = b.dataset.graphics as Look["graphics"]; changed(); };
  for (const k of COLORS) $("cue-" + k).oninput = (e) => { look.cue[k] = (e.target as HTMLInputElement).value; changed(); };

  /* Statistics */
  let sure = false;
  function drawStats() {
    const levels = Object.entries(stats.levels), won = levels.reduce((n, [, l]) => n + l.won, 0), lost = levels.reduce((n, [, l]) => n + l.lost, 0);
    const pc = (a: number, b: number) => { const p = percent(a, b); return p === null ? "–" : p + "%"; };
    $("win-rate").textContent = pc(won, won + lost);
    $("record").textContent = won + lost ? `${won} won, ${lost} lost against the computer` : "Finish a game against the computer to start your record";
    $("levels").innerHTML = levels.map(([name, l]) =>
      `<li><b>${name[0].toUpperCase() + name.slice(1)}</b><i><u style="width:${percent(l.won, l.won + l.lost) ?? 0}%"></u></i><span>${pc(l.won, l.won + l.lost)}</span><small>${l.won} of ${l.won + l.lost}</small></li>`).join("");
    const rows: [string, string | number][] = [
      ["Play time", duration(stats.seconds)], ["Fastest win", stats.fastestWin === null ? "–" : duration(stats.fastestWin)],
      ["Win streak", stats.streak], ["Best streak", stats.bestStreak],
      ["Aiming line", longer(stats) ? `${Math.round(longer(stats) * 12 / 0.34)}% longer` : "Normal"], ["Wins until it grows", LONGER - wins(stats) % LONGER],
      ["Shots that potted", pc(stats.potShots, stats.shots)], ["Best run in one visit", stats.bestRun],
      ["Balls potted", stats.balls], ["Shots taken", stats.shots],
      ["Fouls", stats.fouls], ["Two-player games", stats.twoPlayer],
    ];
    for (const [k, name] of Object.entries(GAMES)) { const g = stats.games[k as Kind]; rows.push([`${name} wins`, `${g.won} of ${g.won + g.lost}`]); }
    $("figures").innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
    sure = false; $("reset-stats").textContent = "Reset stats";
  }
  $("reset-stats").onclick = () => {
    if (!sure) { sure = true; $("reset-stats").textContent = "Press again to erase everything"; return; }
    Object.assign(stats, emptyStats()); saveStats(stats); drawStats();
  };

  drawLook(); drawSets();
  return { refresh() { drawSets(); if ($("tab-stats").getAttribute("aria-selected") === "true") drawStats(); } };
}
