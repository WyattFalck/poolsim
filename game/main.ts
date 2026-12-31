/* Game flow, input and HUD. */
import { aimOffset, drawBack, planAim, type Routine } from "./aim";
import { BREAKS, Break } from "./breaks";
import { planShot, type Level, type Shot } from "./ai";
import { Audio } from "./audio";
import barPicture from "./assets/bar.jpg";
import { SETS, type BallSet } from "./balls";
import { CUES, cuePicture } from "./cue";
import { JUMP, cueLine } from "./eye";
import { Opponent, OPPONENT, blinking, expression, feeling, react, type Person, type Pose, type Shot3 } from "./people";
import { Room } from "./npc";
import { createMenu } from "./menu";
import { PHYS, World, rack, rackFor, type Ball } from "./physics";
import { BallPainter, TableView, type Guide } from "./render";
import { TARGET, groupOf, judge, legalTargets, newState, tidy, type Kind, type Group, type Hand } from "./rules";
import { setSurface, type TableStyle } from "./tables";
import { LONGER, longer, recordGame, recordShot, wins } from "./stats";
import { loadLook, loadStats, saveStats } from "./storage";

type Mode = "menu" | "computer" | "two" | "practice";
type Phase = "menu" | "aim" | "pull" | "strike" | "run" | "think" | "over";
interface Game {
  world: World; mode: Mode; level: Level; phase: Phase; names: [string, string]; state: ReturnType<typeof newState>;
  aim: number; power: number; spin: { side: number; top: number }; hand: Hand; before: number[];
  call: number | null;                     // the called pocket
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T, { W, H, R, V_MAX, DT } = PHYS;
const view = new TableView($<HTMLCanvasElement>('table')), sound = new Audio();
const game: Game = {
  world: new World(rack()), state: newState(), mode: 'menu', level: 'medium', phase: 'menu',
  names: ['You', 'Computer'], aim: 0, power: 0, spin: { side: 0, top: 0 }, hand: null, before: [], call: null
};
let acc = 0, last = 0, clock = 0, heard = 0, fast = false, strikeAt = 0, started = false, toastTimer = 0;
const look = loadLook(), stats = loadStats();
let gameSeconds = 0, unsaved = 0;
let thinker: ReturnType<typeof planShot> | null = null;
let planned: (Shot & { at: number; routine: Routine }) | null = null;
if (import.meta.env.DEV) Object.assign(window, { poolGame: game, poolView: view, poolStats: stats, poolRoom: () => room(), poolBreak: () => { takeBreak(); return away; } });   // for the console

const speedOf = (p: number) => 0.15 + (V_MAX - 0.15) * Math.pow(p, 1.7);
const powerOf = (v: number) => Math.pow(Math.max(0, (v - 0.15) / (V_MAX - 0.15)), 1 / 1.7);
const cueBall = () => game.world.ball(0);
const ids = () => game.world.balls.filter(b => b.on).map(b => b.id);
const computer = () => game.mode === 'computer' && game.state.turn === 1;
const myTurn = () => game.phase === 'aim';
const kind = (): Kind => game.state.kind ?? 'eight';
/** Straight pool is always call-pocket, nine-ball never. In eight-ball medium and hard are, and hard also makes you bank the 8. */
const callRules = () => kind() === 'nine' || game.mode === 'practice' ? null : kind() === 'straight' ? { bankEight: false } : game.mode === 'computer' && game.level !== 'easy' ? { bankEight: game.level === 'hard' } : null;
const calling = () => callRules() !== null && !game.state.breaking;
const bankNow = () => { const t = legalTargets(game.state, ids()); return !!callRules()?.bankEight && t.length === 1 && t[0] === 8; };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/* HUD ---------------------------------------------------------------- */
/** What the two groups are called in the chosen ball set. */
const groupName = (g: Group) => SETS[look.balls].groups[g === "solids" ? 0 : 1];
const capital = (s: string) => s[0].toUpperCase() + s.slice(1);
const icons: Record<number, string> = {};
const icon = (id: number) => icons[id] ||= BallPainter.icon(id);
function toast(title: string, text = '') {
  $('toast-title').textContent = title; $('toast-text').textContent = text;
  $('toast').classList.add('show'); clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => $('toast').classList.remove('show'), 2600);
}
function hud() {
  const on = ids(), practice = game.mode === 'practice';
  for (const p of [0, 1]) {
    const el = $('p' + p), part = (c: string) => el.querySelector<HTMLElement>(c)!, g = game.state.groups[p];
    el.classList.toggle('active', game.phase !== 'menu' && game.phase !== 'over' && (practice ? p === 0 : game.state.turn === p));
    el.hidden = practice && p === 1;
    part('.name').textContent = practice ? 'Practice' : game.names[p];
    part('.face').textContent = game.names[p][0] + (/\d/.exec(game.names[p])?.[0] || '');
    let list = practice ? on.filter(Boolean) : g ? on.filter(i => groupOf(i) === g) : [];
    if (!practice && g && !list.length && on.includes(8)) list = [8];
    if (kind() === 'nine') list = on.filter(Boolean).sort((a, b) => a - b);
    const points = kind() === 'straight' && !practice, n = points ? 0 : kind() === 'nine' ? 9 : practice ? 15 : 7;
    el.classList.toggle('points', points);
    part('.balls').innerHTML = Array.from({ length: n }, (_, i) =>
      list[i] ? `<img src="${icon(list[i])}" alt="${list[i]}">` : '<i></i>').join('');
    part('.group').textContent = practice ? `${n - list.length} potted` : points ? `${game.state.scores![p]} of ${TARGET}` : kind() === 'nine' ? `On the ${list[0]} ball` : g ? (list[0] === 8 ? 'On the 8 ball' : capital(groupName(g))) : 'Open table';
  }
  $('fast').hidden = game.phase !== 'run';
  $('fast').setAttribute('aria-pressed', String(fast));
  document.body.classList.toggle('locked', !myTurn());
  const ask = calling() && game.phase === 'aim' && game.call === null, told = calling() && game.phase === 'think' && game.call !== null;
  $("call").hidden = !ask && !told;
  if (told) $("toast").classList.remove("show");
  $('call').textContent = told ? 'Computer calls the glowing pocket'
    : bankNow() ? 'Tap a pocket to call it. The 8 ball must hit a cushion first' : 'Tap a pocket to call it';
  $('stick').style.transform = `translateY(${game.power * 38}%)`;
  $('fill').style.height = game.power * 100 + '%';
  $('power').setAttribute('aria-valuenow', String(Math.round(game.power * 100)));
  for (const d of document.querySelectorAll<HTMLElement>('.dot')) {
    d.style.left = 50 + game.spin.side * 72 + '%'; d.style.top = 50 - game.spin.top * 72 + '%';
  }
}

/* Flow --------------------------------------------------------------- */
const HOW: Record<Kind, string> = { eight: 'Drag on the table to aim, then pull the cue on the left', nine: 'Hit the lowest ball first. Whoever pots the 9 wins', straight: `Call a pocket for every shot after this. First to ${TARGET} points` };
/** Nine-ball numbers float over the balls until 3 seconds after you start to aim. */
let aimedAt: number | null = null;
const aiming = () => { aimedAt ??= clock; };
const numbersShown = () => kind() !== 'nine' || game.phase === 'menu' || game.phase === 'over' ? 0 : aimedAt === null ? 1 : Math.max(0, Math.min(1, (aimedAt + 3.3 - clock) / 0.3));
/** Take your place at the table, as soon as the graphics are ready. */
function sitDown() {
  if (view.eye.enter() === 'soon') toast('Getting the room ready', 'One moment');
}
/** Everyone else in each place, going about their evening. */
const rooms: Partial<Record<TableStyle, Room>> = {};
const room = () => rooms[look.table] ??= new Room(look.table);
/** Stand back to see the whole table: to call a pocket, or to put the cue ball down. */
let placed = false;
const standBack = () => game.phase === 'aim' && !computer() && (calling() && game.call === null || game.hand !== null && !game.state.breaking && !placed);
/** As soon as you have played, watch from the end of the table until you are to play again. */
let hitAt = 0, long = false, hurry = 1;
function watchFrom() {
  if (['aim', 'pull', 'menu'].includes(game.phase)) long = false;
  else if (game.phase === 'run' && !computer() && game.world.moving) long = true;
  return long;
}
const theirShot = () => computer() && ['think', 'strike', 'run'].includes(game.phase);

/* The opponent you can see: walks to each shot, bends down, plays it and stands back. */
const opponent = new Opponent();
let mood = 0, moodAt = -9;                                    // how they feel about the last shot
let waited = false;                                           // whether they have picked a place to watch this turn from
let away: Break | null = null, outings = 0, inRow = 0;        // what they are doing while you keep potting, how often this game, and the balls you have potted in a row
let decided: Shot | null = null;                              // their next shot, kept until they are back at the table
let mark: Ball | null = null;                                 // the ball they are playing at
let theirs: Shot3 | null = null, theirPose: Pose | null = null;
/** Their next or latest shot, with the cue as it lies now. */
function shotOf(angle: number, aim: number, pull: number): Shot3 {
  const c = cueBall(), { tip, along } = cueLine(c, aim, pull, game.spin.side, game.spin.top);
  return { ball: [c.x, c.y, 0], dir: angle, tip, butt: [tip[0] + along[0] * PHYS.CUE, tip[1] + along[1] * PHYS.CUE, tip[2] + along[2] * PHYS.CUE] };
}
function moveOpponent(dt: number, pull: number) {
  if (game.mode !== 'computer') { theirPose = null; return; }
  if (away) {
    if (computer()) away.wanted = true; if ($('menu').hidden) away.update();
    theirs = null; theirPose = react(away.who.pose, mood, clock - moodAt); if (!away.done) return;
    opponent.rejoin(away.who); endBreak(); waited = false; return;
  }
  let down = false, wait = opponent.where;
  if (computer() && planned && (game.phase === 'think' || game.phase === 'strike')) { theirs = shotOf(planned.angle, game.aim, pull); down = Math.abs(wrap(game.aim - planned.angle)) < 0.12; }
  else if (computer() && game.phase === 'run') down = clock - hitAt < 1;
  else if (!computer()) {
    const c = cueBall(); wait = game.phase === 'aim' ? Opponent.waiting({ x: c.x - Math.cos(game.aim) * 0.95, y: c.y - Math.sin(game.aim) * 0.95, aim: game.aim }, opponent.goal, !waited) : opponent.goal; waited ||= game.phase === 'aim';
  }
  if (computer() || game.phase === 'run') waited = false;
  if (!down && !(computer() && planned)) theirs = null;
  const lead = game.world.balls.find(b => b.on && Math.hypot(b.vx, b.vy) > 0.05) ?? (cueBall().on ? cueBall() : { x: W / 2, y: H / 2 });
  if (theirs && mark) theirs.target = [mark.x, mark.y, PHYS.R];
  const pose = opponent.update(dt, clock, theirs, down, wait, lead); theirPose = react(pose, mood * (1 - opponent.eyeing), clock - moodAt);
}
/** Two balls in a row: they find something to do meanwhile, a seat and a drink first. */
function takeBreak() {
  if (away || !theirPose) return; inRow = 0; const all = BREAKS[look.table], n = outings++, kind = all[n % all.length], here = room();
  away = new Break(here, kind, { x: opponent.x, y: opponent.y, dir: opponent.dir, pose: theirPose }, OPPONENT[look.table], () => (cueBall().on ? cueBall() : { x: W / 2, y: H / 2 })); here.guest = away.who;
}
function endBreak() { if (!away) return; away.cancel(); away.room.guest = null; away = null; }
/** The cue on the table is theirs once they are down on the shot; until then they carry it. */
const settled = () => opponent.low > 0.97;
const guest = (cueShown: boolean): Person | null => theirPose && game.phase !== 'menu' ? { pose: cueShown && computer() ? { ...theirPose, drawn: true } : theirPose, outfit: OPPONENT[look.table], light: [W / 2, H / 2, 1.3, 1.5], seed: 4, blink: blinking(clock, 4), face: expression(theirPose, clock, 4, mood, clock - moodAt) } : null;
function start(mode: Mode, level = game.level, which: Kind = look.game) {
  sound.wake();
  game.mode = mode; game.level = level; started = true; gameSeconds = 0; stats.run = 0;
  game.names = mode === 'two' ? ['Player 1', 'Player 2'] : ['You', 'Computer'];
  game.state = newState(0, which); useBalls(); $('menu').hidden = $('over').hidden = true;
  endBreak(); outings = inRow = 0; decided = null; newRack(); theirs = null; mood = 0; waited = false; opponent.place(Opponent.waiting({ x: -0.4, y: H / 2, aim: 0 }, 0, true)); beginTurn(); view.eye.on = false;
  toast(mode === 'practice' ? 'Practice table' : 'Break',
    which !== 'eight' && mode !== 'practice' ? HOW[which] : callRules()?.bankEight ? 'After this, call every pocket, and bank the 8 ball to win' : callRules() ? 'After this, call a pocket for every shot'
      : HOW.eight);
  sitDown();
}
function newRack() {
  game.world = new World(rackFor(kind())); game.world.spinVisuals = true;
  game.hand = 'kitchen'; view.piles.clear();
}
function placeCue() {
  const c = cueBall(), lim = game.hand === 'kitchen' ? W / 4 : W;
  if (c.on && c.x <= lim && game.world.free(c.x, c.y)) return;
  let best: { x: number; y: number; d: number } | null = null as { x: number; y: number; d: number } | null;
  for (let x = R; x <= Math.min(lim, W - R); x += 0.02) for (let y = R; y < H - R; y += 0.02) {
    const d = Math.hypot(x - W / 4, y - H / 2);
    if ((!best || d < best.d) && game.world.free(x, y)) best = { x, y, d };
  }
  Object.assign(c, { x: best!.x, y: best!.y, on: true, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, z: 0, vz: 0 });
}
function beginTurn() {
  aimedAt = computer() ? -9 : null; placed = false;
  if (game.hand) placeCue();
  game.power = 0; game.spin = { side: 0, top: 0 }; game.call = null; fast = false;
  const c = cueBall(), near = legalTargets(game.state, ids()).map(i => game.world.ball(i))
    .sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0];
  if (near) game.aim = Math.atan2(near.y - c.y, near.x - c.x);
  if (computer()) { game.phase = 'think'; thinker = planShot(game.world, game.state, game.level, game.hand, callRules()); planned = decided = null; }
  else game.phase = 'aim';
  hud();
}
function called(): boolean {
  if (!calling() || game.call !== null) return true;
  toast('Call a pocket first', 'Tap the pocket you are playing for');
  return false;
}
function shoot() {
  if (game.power < 0.02 || !(game.phase === 'aim' || game.phase === 'pull')) return;
  if (!called()) return;
  sound.wake(); $('spin-panel').hidden = true;
  aimedAt = Math.min(aimedAt ?? clock, clock - 3);           // the numbers go as you shoot
  game.phase = 'strike'; strikeAt = clock; hud();
}
/** Holding W raises the back of the cue, to strike down on the ball and make it jump. */
let raising = false, lift = 0;
const mayRaise = () => raising && !computer() && !placing && ['aim', 'pull'].includes(game.phase) && !(calling() && game.call === null);
/** A raised cue has less room to swing. */
const jumpSpeed = (v: number) => v * (1 - 0.4 * lift);
let jumpSeen: { key: string; at: ReturnType<World['traceJump']> } | null = null;
/** Where a jump shot would go at the power drawn so far, or a firm one before you draw back. */
function jumpGuide() {
  const c = cueBall(), v = jumpSpeed(speedOf(game.power || 0.8)), key = [c.x, c.y, game.aim, v, lift, game.spin.side, game.spin.top].join();
  if (jumpSeen?.key !== key) jumpSeen = { key, at: game.world.traceJump(game.aim, v, game.spin.side, game.spin.top, lift * JUMP) };
  return jumpSeen.at;
}
/** The last shot, for what follows it: the cue going on through the ball, and chalk in the air. */
let struck: { x: number; y: number; angle: number; power: number; side: number; top: number; lift: number; room: number; mine: boolean } | null = null;
/** How the cue moves once it has hit: on through the ball, a pause, then back and away. */
function followThrough() {
  const t = clock - hitAt; if (!struck?.mine || game.phase !== 'run' || t > 0.75) return null;
  const on = Math.min(1, t / 0.07), away = Math.max(0, (t - 0.38) / 0.37), k = away * away * (3 - 2 * away);
  return { angle: struck.angle, pull: -struck.room * on * (2 - on) * (1 - k) + 2.6 * k, look: look.cue, side: struck.side, top: struck.top, lift: Math.min(1, struck.lift + 0.25 * k), from: { x: struck.x, y: struck.y } };
}
function contact() {
  const v = planned ? planned.speed : speedOf(game.power);
  { // the cue goes through as far as the first ball in its way
    const c = cueBall(), n = [Math.cos(game.aim), Math.sin(game.aim)], ahead = game.world.balls.filter(b => b.on && b.id).map(b => ({ f: (b.x - c.x) * n[0] + (b.y - c.y) * n[1], s: Math.abs((b.y - c.y) * n[0] - (b.x - c.x) * n[1]) })).filter(o => o.f > 0 && o.s < 0.045).map(o => o.f - 0.075);
    const power = Math.min(1, v / speedOf(1)), room = lift > 0.05 ? 0.02 : Math.max(0, Math.min(0.05 + 0.10 * power, ...ahead));
    struck = { x: c.x, y: c.y, angle: game.aim, power, side: game.spin.side, top: game.spin.top, lift: computer() ? 0 : lift, room: room / 0.28, mine: !computer() };
  }
  game.before = ids(); heard = 0; acc = 0;
  if (computer()) lift = 0;
  game.world.strike(game.aim, jumpSpeed(v), game.spin.side, game.spin.top, lift * JUMP); jumpSeen = null;
  sound.cue(v); game.phase = 'run'; hitAt = clock; hurry = 1; game.hand = null; planned = null; game.power = 0; hud();
}
function settle() {
  if (game.mode === 'practice') {
    game.state.breaking = false;
    game.hand = cueBall().on ? null : 'any';
    if (!ids().some(Boolean)) { newRack(); toast('Table cleared', 'Racked again'); }
    else if (game.hand) toast('Cue ball potted', 'Drag it to a new place');
    return beginTurn();
  }
  const was = game.state, r = judge(was, game.world.log, game.before, calling() ? { ...callRules()!, pocket: game.call } : null);
  if (game.mode === 'computer') {
    mood = feeling(was.turn === 1, r, r.winner === null ? null : r.winner === 1); moodAt = clock;
    if (was.turn === 0) recordShot(stats, r);
    if (r.winner !== null) recordGame(stats, game.level, r.winner === 0, gameSeconds, kind());
  } else if (r.winner !== null) stats.twoPlayer++;
  saveStats(stats);
  game.state = r.state; game.hand = null;
  if (r.winner !== null) {
    game.phase = 'over'; hud();
    const you = game.mode === 'computer' && r.winner === 0;
    $('over-title').textContent = you ? 'You win' : `${game.names[r.winner]} wins`;
    $('over-text').textContent = r.text + (r.winner === was.turn ? '' : ` (${game.names[was.turn]})`) + (you && wins(stats) % LONGER === 0 ? `. That makes ${wins(stats)} wins, so your aiming line is now longer!` : '');
    $('over').hidden = false; $('again').focus();
    return;
  }
  game.hand = tidy(game.world, r);
  inRow = was.turn === 0 && r.state.turn === 0 ? inRow + Math.max(1, r.made) : 0;
  if (game.mode === 'computer' && inRow >= 2) takeBreak();
  if (r.rerack) newRack();
  const stuck = !r.rerack && bankNow() && game.world.inJaws(8);     // nobody could ever bank it from there
  if (stuck) game.world.spot(8);
  const who = game.names[r.state.turn], own = who === 'You';
  const more = stuck ? ". The 8 ball is back on its spot" : "";
  if (r.foul && kind() === 'straight') toast(r.foul, `${r.text}. ${who} ${own ? 'have' : 'has'} ${r.hand ? 'ball in hand' : 'the next shot'}`);
  else if (r.refill) toast('New rack', `${who} ${own ? 'carry' : 'carries'} on`);
  else if (r.foul) toast(r.foul, (r.text && !r.rerack ? `${r.text}. ` : '') + (r.rerack ? `${r.text}. ${who} to break` : `${who} ${own ? 'have' : 'has'} ball in hand`) + more);
  else if (r.assigned) toast(`${game.names[was.turn]} ${game.names[was.turn] === 'You' ? 'are' : 'is'} on ${groupName(r.assigned)}`);
  else if (stuck) toast("The 8 ball is back on its spot", "It cannot be banked from the mouth of a pocket");
  else if (r.text) toast(r.text, r.state.turn !== was.turn ? `${who}${own ? "r turn" : who === 'Computer' ? "'s turn" : ' to play'}` : '');
  else if (r.state.turn !== was.turn) toast(own ? 'Your turn' : `${who}${who === 'Computer' ? "'s turn" : ' to play'}`);
  beginTurn();
}

function think() {
  if (!planned) {
    const t = performance.now();
    while (performance.now() - t < 10) {
      if (!decided) { const r = thinker!.next(); if (r.done) decided = r.value; }
      if (decided && away) return;                           // they are on their way back
      if (decided) {
        const s = decided, c = cueBall();
        if (game.hand) { c.x = s.x; c.y = s.y; }
        // Now and then it considers another of its balls first.
        const others = legalTargets(game.state, ids()).map(i => wrap(Math.atan2(game.world.ball(i).y - c.y, game.world.ball(i).x - c.x) - s.angle)).filter(a => Math.abs(a) > 0.15);
        const glance = !game.state.breaking && others.length && Math.random() < 0.35 ? others[Math.floor(Math.random() * others.length)] : null;
        mark = game.world.aimedAt(s.angle, legalTargets(game.state, ids()));
        planned = { ...s, at: clock + opponent.timeTo(shotOf(s.angle, s.angle, 0)), routine: planAim(wrap(game.aim - s.angle), glance, Math.max(0, Math.min(1, 1.2 - (s.ease ?? 0.5)))) };
        game.spin = { side: s.side, top: s.top };
        if (calling()) game.call = s.pocket;
        break;
      }
    }
    return;
  }
  const t = Math.max(0, clock - planned.at);                 // they have to walk there first
  game.aim = planned.angle + aimOffset(planned.routine, t);
  game.power = drawBack(planned.routine, t) * powerOf(planned.speed);
  hud();
  if (t > planned.routine.shoot) { game.aim = planned.angle; game.phase = 'strike'; strikeAt = clock; }
}

function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now; clock += dt;
  if ($('menu').hidden && game.phase !== 'over') {
    stats.seconds += dt; gameSeconds += dt; unsaved += dt;
    if (unsaved > 10) { unsaved = 0; saveStats(stats); }
  }
  if (game.phase === 'think') think();
  else if (game.phase === 'strike' && clock - strikeAt > 0.07) contact();
  else if (game.phase === 'run') {
    // With one ball left rolling after 4 seconds there is little to wait for.
    const rolling = () => game.world.balls.filter(b => b.on && (b.vx || b.vy || b.wx || b.wy || b.z || b.vz)).length, left = rolling();
    hurry += ((clock - hitAt > 4 && left < 2 ? 4 : 1) - hurry) * Math.min(1, dt * 5);
    const rate = fast ? 5 : hurry; acc += dt * rate;
    const log = game.world.log;
    let potted = false, told = log.length;
    for (let after = 0; acc >= DT && game.world.moving; acc -= DT, after += DT / rate) {
      game.world.step();
      for (; told < log.length; told++) sound.event(log[told], after);
    }
    // A ball only spinning on the spot can take half a minute to stop on ice, and changes nothing.
    if (!rolling()) for (const b of game.world.balls) b.wz = 0;
    for (; heard < log.length; heard++) {
      const e = log[heard];
      if (e.type === 'pot') { potted = true; view.piles.drop(game.world.ball(e.a), e.pocket, e.vx, e.vy); }
      else if (e.type === 'off') potted = true;
    }
    if (potted) hud();
    if (!game.world.moving && !view.piles.busy) settle();
  }
  for (const b of game.world.balls) if (b.on) view.piles.take(b.id);      // back in play
  const knock = view.piles.update(dt * (fast ? 2 : 1));
  if (knock > 0.15) sound.knock(knock);
  const pull = game.phase === 'strike' ? game.power * Math.max(0, 1 - (clock - strikeAt) / 0.07) : game.power;
  if (game.phase !== 'strike') { lift += ((mayRaise() ? 1 : 0) - lift) * (1 - Math.exp(-dt * 9)); if (lift < 0.01 && !mayRaise()) lift = 0; else if (lift > 0.995) lift = 1; }
  moveOpponent(dt, pull);
  const show = (!computer() || settled()) && ['aim', 'pull', 'strike', 'think'].includes(game.phase) && cueBall().on && !placing;
  let guide: Guide | null = null;
  if (show && game.phase !== 'think') {
    const g = lift > 0.05 ? jumpGuide() : game.world.trace(game.aim), c = cueBall();
    guide = { ...g, angle: game.aim, from: c, longer: game.mode === 'two' ? 0 : longer(stats), legal: game.mode === 'practice' || (g.ball !== null && legalTargets(game.state, ids()).includes(g.ball.id)) };
  }
  if (['aim', 'menu'].includes(game.phase)) view.eye.work(5);
  view.eye.move(dt, cueBall(), game.aim, !computer() && !placing && ['aim', 'pull', 'strike'].includes(game.phase), innerWidth / innerHeight, watchFrom(), standBack(), lift);
  const here = room(); if ($('menu').hidden) here.update(dt);
  view.eye.hit = struck && game.phase === 'run' ? { x: struck.x, y: struck.y, angle: struck.angle, power: struck.power, ago: clock - hitAt } : null;
  view.draw({ balls: game.world.balls, cue: followThrough() ?? (show ? { angle: game.aim, pull, look: computer() ? CUES.House : look.cue, ...game.spin, lift } : null), guide, hand: game.hand !== null && myTurn(), time: clock,
    call: calling() && !['run', 'over', 'menu'].includes(game.phase) ? { pocket: game.call } : null,
    numbers: numbersShown(), guest: guest(show), others: here.people(), darts: here.darts(), leaning: away?.cue ?? null, beads: here.games.flatMap(g => g.world.balls.filter(b => b.on).map(ball => ({ ball, y: g.y }))) }, dt);
  requestAnimationFrame(frame);
}

/* Input -------------------------------------------------------------- */
let placing = false, swinging: number | null = null;
let drag: { a: number; x: number; y: number; moved: boolean } | null = null;
const table = $('table'), angleTo = (p: { x: number; y: number }) => Math.atan2(p.y - cueBall().y, p.x - cueBall().x);
table.addEventListener('pointerdown', e => {
  $('spin-panel').hidden = true;
  if (e.button) return;
  if (view.eye.on && theirShot()) { table.setPointerCapture(e.pointerId); swinging = e.clientX; return; }      // walk round the table to watch
  if (!myTurn()) return;
  table.setPointerCapture(e.pointerId);
  if (game.hand && view.onCueBall(e, cueBall())) placing = true;
  else drag = { a: angleTo(view.placeAt(e)), x: e.clientX, y: e.clientY, moved: false };
});
table.addEventListener('pointermove', e => {
  if (swinging !== null) {
    if (theirShot() && view.eye.on) view.eye.swing((e.clientX - swinging) * 0.006);
    swinging = e.clientX; return;
  }
  const p = view.placeAt(e);
  if (placing) {
    const x = Math.max(R, Math.min((game.hand === 'kitchen' ? W / 4 : W - R), p.x)), y = Math.max(R, Math.min(H - R, p.y));
    if (game.world.free(x, y)) Object.assign(cueBall(), { x, y });
  } else if (drag && myTurn() && calling() && game.call === null) {
    return;                                       // the cue stays put until a pocket is called
  } else if (drag && myTurn()) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) drag.moved = true;
    if (drag.moved) { aiming(); placed = true; }
    if (view.eye.on) {
      if (drag.moved) game.aim = wrap(game.aim + (e.clientX - drag.x) * 0.0009);      // turn your head
      if (drag.moved) drag.x = e.clientX;
      return;
    }
    const a = angleTo(p);
    if (drag.moved) game.aim = wrap(game.aim + wrap(a - drag.a));   // turn with the finger, as if holding the cue
    if (drag.moved) drag.a = a;
  } else if (myTurn()) {
    table.style.cursor = game.hand && view.onCueBall(e, cueBall()) ? 'grab' : !view.eye.failed ? 'ew-resize' : 'crosshair';
  } else table.style.cursor = view.eye.on && theirShot() ? 'grab' : 'default';
});
const release = (e: PointerEvent) => {
  if (drag && !drag.moved && e.type === 'pointerup' && myTurn()) {
    const near = view.pocketAt(e), a = angleTo(view.placeAt(e));
    if (calling() && near >= 0) { game.call = near; hud(); }
    else if (called() && (!view.eye.on || Math.abs(wrap(a - game.aim)) < 1)) { game.aim = a; aiming(); }      // not at a place behind the ball
  }
  drag = null; placing = false; swinging = null;
};
table.addEventListener('pointerup', release); table.addEventListener('pointercancel', release);

/** Hold the right button and drag to lean and look round other balls; let go to come back. */
let leaning: { x: number; y: number } | null = null;
const upright = () => { leaning = null; view.eye.lean = { side: 0, up: 0 }; };
addEventListener('pointerdown', e => { if (e.button === 2 && view.eye.on && $('menu').hidden && $('over').hidden) leaning = { x: e.clientX, y: e.clientY }; });
addEventListener('pointermove', e => {
  if (!leaning) return;
  if (!(e.buttons & 2)) return upright();
  view.eye.leanBy((e.clientX - leaning.x) * 0.0022, (leaning.y - e.clientY) * 0.0022);
  leaning = { x: e.clientX, y: e.clientY };
});
for (const t of ['pointerup', 'pointercancel'] as const) addEventListener(t, e => { if (leaning && !(e.buttons & 2)) upright(); });
addEventListener('blur', () => { upright(); raising = false; });
addEventListener('keydown', e => { if (e.code === 'KeyW' && !e.ctrlKey && !e.metaKey && !e.altKey) raising = true; });
addEventListener('keyup', e => { if (e.code === 'KeyW') raising = false; });
addEventListener('contextmenu', e => {
  if (!$('menu').hidden || !$('over').hidden) return;
  e.preventDefault();
});

const bar = $('power'); let pullFrom: number | null = null;
bar.addEventListener('pointerdown', e => { if (!e.button && myTurn() && called()) { bar.setPointerCapture(e.pointerId); pullFrom = e.clientY; game.phase = 'pull'; game.power = 0; hud(); $('spin-panel').hidden = true; document.body.classList.remove('locked'); } });
bar.addEventListener('pointermove', e => {
  if (pullFrom === null) return;
  game.power = Math.max(0, Math.min(1, (e.clientY - pullFrom) / (bar.clientHeight * 0.62))); hud(); document.body.classList.remove('locked');
});
const letGo = (e: PointerEvent) => {
  if (pullFrom === null) return;
  pullFrom = null;
  if (e.type === 'pointerup' && game.power > 0.03) return shoot();
  game.phase = 'aim'; game.power = 0; hud();
};
bar.addEventListener('pointerup', letGo); bar.addEventListener('pointercancel', letGo);

const wheel = $('wheel'); let wheelY: number | null = null, wheelPos = 0;
/** roll: how far the wheel appears to turn, in pixels. */
const fine = (d: number, roll = d * 1500) => { if (myTurn() && called()) { aiming(); game.aim = wrap(game.aim + d); wheelPos += roll; wheel.style.backgroundPositionY = `0, ${wheelPos}px`; } };
wheel.addEventListener('pointerdown', e => { if (e.button) return; wheel.setPointerCapture(e.pointerId); wheelY = e.clientY; });
wheel.addEventListener('pointermove', e => { if (wheelY !== null) { fine((e.clientY - wheelY) * 0.00015, e.clientY - wheelY); wheelY = e.clientY; } });
for (const t of ['pointerup', 'pointercancel'] as const) wheel.addEventListener(t, () => { wheelY = null; });

const pad = $('spin-pad');
const setSpin = (e: PointerEvent) => {
  const b = pad.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 2 - 1, y = 1 - (e.clientY - b.top) / b.height * 2;
  const s = x / 1.44, t = y / 1.44, k = Math.min(1, 0.5 / (Math.hypot(s, t) || 1));   // past half a radius the tip miscues
  game.spin = { side: s * k, top: t * k }; hud();
};
let spinning = false;
pad.addEventListener('pointerdown', e => { if (myTurn()) { spinning = true; pad.setPointerCapture(e.pointerId); setSpin(e); } });
pad.addEventListener('pointermove', e => { if (spinning) setSpin(e); });
for (const t of ['pointerup', 'pointercancel'] as const) pad.addEventListener(t, () => { spinning = false; });
$('spin').onclick = () => { if (myTurn()) $('spin-panel').hidden = !$('spin-panel').hidden; };
$('spin-reset').onclick = () => { game.spin = { side: 0, top: 0 }; hud(); };

addEventListener('keydown', e => {
  if (!$('menu').hidden || !$('over').hidden || !myTurn()) return;
  const step = e.shiftKey ? 0.0005 : 0.006, onButton = e.target instanceof Element && e.target.closest('button');
  if (e.key === 'ArrowLeft') fine(-step);
  else if (e.key === 'ArrowRight') fine(step);
  else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { if (called()) game.power = Math.max(0, Math.min(1, game.power + (e.key === 'ArrowUp' ? 0.02 : -0.02))); hud(); }
  else if (/^[1-6]$/.test(e.key) && calling()) { game.call = Number(e.key) - 1; hud(); }
  else if ((e.key === ' ' || e.key === 'Enter') && !onButton) shoot();
  else return;
  e.preventDefault();
});

for (const b of document.querySelectorAll<HTMLElement>('[data-mode]')) b.onclick = () => start(b.dataset.mode as Mode, b.dataset.level as Level | undefined);
const openMenu = () => { $('resume').hidden = !started || game.phase === 'over'; $('over').hidden = true; $('menu').hidden = false; menu.refresh(); };
$('menu-btn').onclick = $('to-menu').onclick = openMenu;
$('resume').onclick = () => { $('menu').hidden = true; };
$('again').onclick = () => start(game.mode, game.level, kind());
$('fast').onclick = () => { fast = !fast; hud(); };
$('mute').onclick = () => { sound.on = !sound.on; $('mute').textContent = sound.on ? 'Sound on' : 'Sound off'; };

let unrolled: BallSet | null = null;
/** The chosen balls, unless the game needs numbers and they have none. */
function useBalls() {
  const set = kind() === 'nine' && !SETS[look.balls].numbered ? 'black' : look.balls;
  BallPainter.use(set);
  if (set !== unrolled) { unrolled = set; view.eye.setBalls(set); }
  for (const k in icons) delete icons[k];
}
let shown: TableStyle | null = null;
function applyLook() {
  view.eye.quality = look.graphics;
  if (look.table !== shown) {
    shown = look.table; setSurface(shown); view.useTable(shown);
    if (computer() && game.phase === 'think') beginTurn();       // its plan was for the old table
  }
  useBalls();
  $('stick').style.backgroundImage = `url(${cuePicture(look.cue, 900, 28, true)})`;
  hud();
}
const menu = createMenu(look, stats, applyLook);
addEventListener('pagehide', () => saveStats(stats));

/* Boot --------------------------------------------------------------- */
document.documentElement.style.setProperty('--bar', `url(${barPicture})`);         // also behind the menu; kept here so the file holds it once
const fit = () => view.resize($('slot').getBoundingClientRect());
addEventListener('resize', fit); fit();
document.fonts.load('800 40px "Barlow Semi Condensed"').then(() => { BallPainter.reset(); if (unrolled) view.eye.setBalls(unrolled); for (const k in icons) delete icons[k]; hud(); menu.refresh(); }, () => {});
applyLook(); requestAnimationFrame(frame);
setTimeout(() => view.eye.prepare(), 300);          // ready by the time you start
