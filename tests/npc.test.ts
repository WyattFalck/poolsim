import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { Room, blocked, route } from "../game/npc";
import { TEXELS, fill } from "../game/people";
import { PHYS } from "../game/physics";
import { model } from "../game/place";
import { PUB_SEATS } from "../game/rooms";
import { TABLES, type TableStyle } from "../game/tables";

const { W, H } = PHYS;
describe("everyone else in the room", () => {
  it("finds a way round the furniture", () => {
    for (const [a, b] of [[{ x: 5.4, y: 4.5 }, { x: -1.6, y: -2.4 }], [{ x: 3.0, y: -4.1 }, { x: -0.7, y: 4.9 }], [{ x: 3.55, y: 1.5 }, { x: 0.5, y: -4.2 }]]) {
      const way = route(a, b); let at = a; expect(way[way.length - 1]).toEqual(b);
      for (const p of way) { for (let k = 0.05; k < 0.95; k += 0.05) expect(blocked({ x: at.x + (p.x - at.x) * k, y: at.y + (p.y - at.y) * k })).toBe(false); at = p; }
    }
  });
  it("gives each a varied evening, and real games of pool", () => {
    const room = new Room("blue"), did = room.npcs.map(() => new Set<string>()), row = new Float32Array(TEXELS * 4), was = room.npcs.map((n) => ({ x: n.x, y: n.y })); let shots = 0, runs = [false, false], through = 0, jumps = 0, samples = 0;
    for (let t = 0; t < 900; t += 0.05) {
      room.update(0.05);
      room.games.forEach((g, i) => { if (g.phase === "run" && !runs[i]) shots++; runs[i] = g.phase === "run"; for (const b of g.world.balls) if (b.on) expect(b.x > -0.1 && b.x < W + 0.1 && b.y > -0.1 && b.y < H + 0.1).toBe(true); });
      room.npcs.forEach((n, i) => {
        did[i].add(n.doing); if (Math.hypot(n.x - was[i].x, n.y - was[i].y) > 0.45) jumps++; was[i] = { x: n.x, y: n.y };
        if (i < 11) { samples++; const lap = 0.02;                                    // brushing past
          if (Math.abs(n.x - W / 2) < 1.26 - lap && [0, -3.3, 3.4].some((y) => Math.abs(n.y - y - H / 2) < 0.70 - lap)) through++; }
      });
    }
    for (const p of room.people()) { fill(row, 0, p); expect(row.every(Number.isFinite)).toBe(true); }
    console.log("shots", shots, "games finished", room.games.map((g) => g.games).join(), "| in a table", through, "of", samples, "| jumps", jumps, "|", did.slice(0, 11).map((s) => s.size).join(" "));
    for (const s of did.slice(0, 11)) expect(s.size).toBeGreaterThanOrEqual(3);
    expect(shots).toBeGreaterThan(25); expect(through).toBe(0); expect(jumps).toBe(0);
  }, 60000);
  it("finishes a shot when the other player leaves", () => {
    const room = new Room("blue"), g = room.games[0]; let t = 0;
    for (; t < 900 && !(g.phase === "aim" && g.players.length === 2 && g.playing); t += 0.05) room.update(0.05);
    const me = g.playing!, shot = g.shot; expect(shot).not.toBeNull(); g.leave(g.players.find((p) => p !== me)!); expect(g.shot).toBe(shot); expect(g.phase).toBe("aim");
    for (let i = 0; i < 200 && (g.phase as string) !== "run"; i++) room.update(0.05);
    expect(g.phase).toBe("run"); expect(g.playing).toBeNull();
  }, 30000);
  it("keeps the arena and the lake alive and off your table", () => {
    for (const place of ["green", "ice"] as TableStyle[]) { const room = new Room(place), from = room.npcs.map((n) => [n.x, n.y]); let moved = false; for (let t = 0; t < 60; t += 0.1) { room.update(0.1); moved ||= room.npcs.some((n, i) => Math.hypot(n.x - from[i][0], n.y - from[i][1]) > 0.5); for (const n of room.npcs) expect(Math.abs(n.x - W / 2) > 1.5 || Math.abs(n.y - H / 2) > 1).toBe(true); } expect(moved).toBe(true); }
  });
  it("models every place with sound numbers and stools where people sit", () => {
    for (const place of Object.keys(TABLES) as TableStyle[]) { const { mesh, drawn, vertices } = model(place); expect(drawn).toBe(mesh.idx.length); expect(vertices).toBe(mesh.count); expect(mesh.p.every(Number.isFinite) && mesh.n.every(Number.isFinite)).toBe(true); expect(Math.max(...mesh.idx.slice(0, 5000))).toBeLessThan(vertices); }
    expect(PUB_SEATS.length).toBe(9);
  });
  it("has light worked out for every corner of every place", () => {
    for (const place of Object.keys(TABLES) as TableStyle[]) expect(gunzipSync(readFileSync(`game/assets/light/${place}.light`)).length, `${place}: bake it again, see README.md`).toBe(model(place).vertices * 3);
  });
});
