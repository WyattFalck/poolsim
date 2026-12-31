# PoolSim

Pool in the browser, seen from behind the cue: eight-ball, nine-ball and straight pool, written in TypeScript. It runs entirely on your computer:
no account, login or server.

## Play

**[Play it in your browser](https://wyattfalck.github.io/poolsim/)**

To have your own copy, build the game once (see [Development](#development)), then open `dist/index.html` with a double-click. The whole
game is in that one file: copy it to another computer, or put it on any web host, GitHub Pages included. Offline it
uses a plainer font.

- Play the computer on easy, medium or hard, a friend on the same computer, or practise alone
- Three tables: a bar, a tournament arena, and a frozen lake where the balls slide
- Twelve ball sets, 18 cues or one you design, and a record of your wins
- Every 5 wins in a row against the computer lengthen your aiming line, until you lose

| Control | What it does |
|---|---|
| Drag | Aim; on the computer's turn, look round the table |
| Power bar | Pull down and let go to shoot |
| Fine adjustment wheel | Small changes of aim |
| White ball, top right | Choose where the cue hits, for spin |
| Click a pocket | Call it, when the rules ask for a call |
| Right-drag | Lean to see round other balls |
| Hold W | Raise the cue for a jump shot |

## Development

```
git clone https://github.com/WyattFalck/poolsim.git
cd poolsim
```

Then, with [pixi](https://pixi.sh/), which also supplies Node.js (or with [Node.js](https://nodejs.org/)
installed, `npm install` once and then `npm run` in place of `pixi run`):

```
pixi run dev       # local server for working on the game; refresh to see changes
pixi run test      # physics, rules, and the computer playing full games
pixi run build     # type-check, then pack everything into dist/index.html
```

- `game/physics.ts`: ball motion, spin, throw, jumps, cushions and pockets (SI units, constants in `PHYS`)
- `game/rules.ts`: rules of the three games
- `game/ai.ts`: computer player
- `game/aim.ts`: how the computer lines up a shot, at a human pace
- `game/pockets.ts`: potted balls dropping and piling up in the pockets
- `game/net.ts`: the pocket nets
- `game/tables.ts`: the table styles, with each one's friction
- `game/balls.ts`: the ball sets; add one to `sets` and it appears in the menu
- `game/render.ts`, `game/audio.ts`: drawing and sound; the flat view from above is only for computers without 3D graphics
- `game/eye.ts`, `game/eye.glsl`: the view from behind the cue (right-drag to lean, W to raise the cue for a jump shot), traced in WebGL 2 from the table
  pictures and the shapes in `art/scene.glsl`
- `game/place.ts`, `game/place.glsl`, `game/scenery.ts`: the bar, the arena and the lake: their 3D models, their materials, and drawing them
- `game/finish.ts`, `game/finish.glsl`, `game/motes.ts`: the film stage, which turns the drawn view into the picture you see: light in the smoke, mirrored floors, smooth
  edges, blur in the distance, glow, and dust, snow and chalk in the air. On a slow computer the game gives these up one by one (`detail` in `game/eye.ts`); the Table tab has a setting for it
- `game/figure.ts` moves the modelled people, `game/figures.ts` draws them, and `art/pack-people.mjs` makes them from the originals. `game/people.glsl` draws the simpler ones that slower computers and the Fast setting get
- `game/wear.glsl`: scratches, chipped varnish and the gaps between parts, for everything hard. How bright the room and the tables are is `BRIGHT` in `game/scenery.ts`
- `game/rooms.ts`: where the furniture stands
- `game/npc.ts`: what everyone else does: darts, drinks, sitting down, walking round the furniture, and real games on the other tables
- `game/people.ts`, `game/person.glsl`, `game/people.glsl`: the opponent and the people around, posed in the first and drawn by the others
- `game/program.ts`: compiling shaders. Write `0.0`, not `0`, inside `vec2(...)` and the like: Windows cannot tell which is meant and
  the graphics process stops
- `game/main.ts`: game flow and input
- `game/menu.ts`, `game/cue.ts`: menu tabs, cue designs
- `game/stats.ts`, `game/storage.ts`: your record and choices, saved in the browser
- `game/assets/`: pictures of the tables (with small ones for the menu) and the bar, path-traced from the 3D model in `art/scene.glsl`.
  To render them again, run the game, open `/art/index.html?view=table&style=ice` (any name in
  `game/tables.ts`), or `?view=bar`, and save
  the finished picture. If the cushions or pockets move in `physics.ts`, change them there and in `game/eye.glsl` too.
  The slope of the cushions is drawn over the pictures (`drawCushions` in `game/render.ts`).

- `game/assets/light/`: the light in each place, worked out ahead of time. After any change to a model in `game/place.ts`, work it out again
  (a minute or two each; `green` is the arena and `ice` the lake):

```
npx rolldown art/bake.ts --platform node -o bake.mjs
node bake.mjs blue 48 game/assets/light/blue.light
```

## Rules

Eight-ball depends on the level:

| Level | Rules |
|---|---|
| Easy, two players | Pot the 8 ball last, in any pocket |
| Medium | Call the pocket on every shot after the break |
| Hard | As medium, and the 8 ball must come off a cushion |

The computer pots about 35% of its shots on easy, 50% on medium and 85% on hard (`SKILL` in
`game/ai.ts`). On hard, an 8 ball resting in the mouth of a pocket goes back on its spot, because it
could never be banked from there.

Those rates are for the blue table. The computer plans with the physics of whichever table is chosen.

Potting your ball in a pocket you didn't call ends your turn. Potting the 8 ball the wrong way loses.

A ball that leaves the table is a foul. The 8 ball leaving it loses the game; the 9, and any ball in straight pool, goes back on its spot.

Nine-ball: hit the lowest ball first; after a good hit any potted ball counts, and the 9 wins at any time.
A foul gives the other player the cue ball in hand. There is no calling, push-out or three-foul rule.

Straight pool: call a pocket for every shot after the break. If a ball drops there, every ball potted on the
shot scores a point; otherwise they go back on the spot. A foul costs a point, or two on the break. When one
ball is left the other fourteen are racked again. First to 30 (`TARGET` in `game/rules.ts`) wins.

## License

[MIT](LICENSE)

The modelled people are from the [Microsoft Rocketbox library](https://github.com/microsoft/Microsoft-Rocketbox), also MIT, copyright (c) 2020 Microsoft: see `game/assets/people/NOTICE.txt`.
