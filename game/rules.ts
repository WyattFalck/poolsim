/* Rules of eight-ball, nine-ball and straight pool. State is plain data; judge() reads a finished shot's log. */

import { POCKETS, type ShotEvent, type World } from "./physics";

export type Kind = "eight" | "nine" | "straight";
/** Points that win a game of straight pool. */
export const TARGET = 30;
export type Group = "solids" | "stripes";
export type Hand = "any" | "kitchen" | null;     // where the cue ball may be placed
export interface State { turn: number; groups: [Group | null, Group | null]; breaking: boolean; kind?: Kind; scores?: [number, number] }      // kind: eight-ball unless given
/** Call-pocket rules: only balls in the called pocket count, and the 8 may have to be banked. */
export interface Call { pocket: number | null; bankEight: boolean }
export interface Outcome {
  state: State; foul: string | null; winner: number | null; hand: Hand;
  respot: number[];                        // balls to put back on the spot
  refill: boolean;                         // straight pool: rack the potted balls again
  rerack: boolean; text: string; assigned?: Group;
  made: number;                            // balls of the shooter's that count
}

export const groupOf = (id: number): Group | "cue" | "eight" => id === 0 ? 'cue' : id === 8 ? 'eight' : id < 8 ? 'solids' : 'stripes';
const otherGroup = (g: Group): Group => g === 'solids' ? 'stripes' : 'solids';
export const newState = (turn = 0, kind: Kind = "eight"): State => ({ turn, groups: [null, null], breaking: true, kind, scores: [0, 0] });

/* Object balls the player to shoot may hit first. onTable is a list of ids. */
export function legalTargets(state: State, onTable: number[]): number[] {
  const mine = state.groups[state.turn], objects = onTable.filter(i => i !== 0);
  if (state.kind === 'nine') return objects.length ? [Math.min(...objects)] : [];
  if (state.kind === 'straight') return objects;
  if (state.breaking) return objects;
  if (!mine) return objects.filter(i => i !== 8);
  const left = objects.filter(i => groupOf(i) === mine);
  return left.length ? left : objects.filter(i => i === 8);
}

/** Did the 8 come off a cushion on its way in? Brushing the rail beside the pocket is not a bank. */
function banked(log: ShotEvent[], pocket: number): boolean {
  const p = POCKETS[pocket];
  return log.some(e => e.type === "rail" && e.a === 8 && !e.jaw && e.v > 0.05 && Math.hypot(e.x - p.x, e.y - p.y) > 0.2);
}

/* before: ids on the table when the shot was played. */
export function judge(state: State, log: ShotEvent[], before: number[], call: Call | null = null): Outcome {
  const me = state.turn, foe = 1 - me;
  const pots = log.filter(e => e.type === "pot"), potted = pots.map(e => e.a), gone = log.filter(e => e.type === "off").map(e => e.a), scratch = potted.includes(0) || gone.includes(0);
  const at = log.findIndex(e => e.type === "ball" && (e.a === 0 || e.b === 0)), hit = log[at];
  const first = hit?.type === "ball" ? hit.a || hit.b : null;
  const objects = potted.filter(i => i !== 0);
  const next: State = { ...state, groups: [...state.groups], breaking: false };
  const out: Outcome = { state: next, foul: null, winner: null, hand: null, respot: [], refill: false, rerack: false, text: '', made: 0 };

  if (gone.length) out.foul = gone.includes(0) ? 'Cue ball off the table' : 'Ball off the table';
  else if (scratch) out.foul = 'Cue ball potted';
  else if (first === null) out.foul = 'No ball hit';
  else if (!legalTargets(state, before).includes(first)) out.foul = state.kind === 'nine' ? `The ${legalTargets(state, before)[0]} had to be hit first` : first === 8 ? 'Hit the 8 ball first' : 'Wrong ball hit first';
  else if ((!state.breaking || state.kind === 'straight') && !log.slice(at + 1).some(e => e.type === 'rail' || e.type === 'pot')) out.foul = 'No cushion after contact';

  if (state.kind === 'straight') {
    const r = judgeStraight(out, state, pots.filter(e => e.a), before, scratch, call);
    r.respot.push(...gone.filter(i => i)); return r;
  }

  if (state.breaking) {
    const toRail = new Set(log.filter(e => e.type === 'rail' && e.a !== 0).map(e => e.a));
    if (!objects.length && !scratch && !gone.length && toRail.size < 4) {
      next.turn = foe; next.breaking = true;
      return { ...out, foul: 'Weak break', rerack: true, text: 'Four balls must reach a cushion' };
    }
    if (state.kind === 'nine') return judgeNine(out, me, [...objects, ...gone.filter(i => i)]);
    if (objects.includes(8) || gone.includes(8)) { out.respot = [8]; out.text = 'The 8 ball goes back on its spot'; }
    if (out.foul) { next.turn = foe; out.hand = 'kitchen'; }
    else if (!objects.length) next.turn = foe;
    else out.made = objects.filter(i => i !== 8).length;
    return out;
  }

  if (state.kind === 'nine') return judgeNine(out, me, [...objects, ...gone.filter(i => i)]);

  if (gone.includes(8)) { out.winner = foe; out.text = 'The 8 ball left the table'; return out; }
  if (objects.includes(8)) {
    const onEight = state.groups[me] && !before.some(i => groupOf(i) === state.groups[me]);
    const pocket = pots.find(e => e.a === 8)!.pocket;
    const fault = out.foul ? 'Foul while potting the 8 ball' : !onEight ? 'Potted the 8 ball too early'
      : call && call.pocket !== pocket ? 'The 8 ball went in the wrong pocket'
      : call?.bankEight && !banked(log, pocket) ? 'The 8 ball had to come off a cushion' : null;
    out.winner = fault ? foe : me;
    if (!fault) out.made = 1;
    out.text = fault ?? (call?.bankEight ? 'Banked the 8 ball' : 'Potted the 8 ball');
    return out;
  }
  if (out.foul) { next.turn = foe; out.hand = 'any'; return out; }
  const counted = call ? pots.filter(e => e.a && e.pocket === call.pocket).map(e => e.a) : objects;
  if (!state.groups[me] && counted.length) {
    const mine: Group = counted[0] < 8 ? "solids" : "stripes";
    next.groups[me] = out.assigned = mine; next.groups[foe] = otherGroup(mine);
  }
  const mine = (i: number) => groupOf(i) === next.groups[me];
  out.made = counted.filter(mine).length;
  if (!out.made) {
    next.turn = foe;
    if (call && objects.some(i => !state.groups[me] || mine(i))) out.text = 'Not the called pocket';
  }
  return out;
}

/** Nine-ball: any ball counts after a good hit on the lowest one, and the 9 wins at any time. */
function judgeNine(out: Outcome, me: number, objects: number[]): Outcome {
  if (out.foul) {
    if (objects.includes(9)) { out.respot = [9]; out.text = 'The 9 ball goes back on its spot'; }
    out.state.turn = 1 - me; out.hand = 'any'; return out;
  }
  out.made = objects.length;
  if (objects.includes(9)) { out.winner = me; out.text = 'Potted the 9 ball'; }
  else if (!out.made) out.state.turn = 1 - me;
  return out;
}

/** Straight pool: a point a ball, as long as one drops in the called pocket. Everything else comes back up. */
function judgeStraight(out: Outcome, state: State, pots: { a: number; pocket: number }[], before: number[], scratch: boolean, call: Call | null): Outcome {
  const me = state.turn, scores: [number, number] = [...(state.scores ?? [0, 0])];
  out.state.scores = scores;
  if (!out.foul && !state.breaking && pots.some(e => !call || e.pocket === call.pocket)) out.made = pots.length;
  if (out.made) {
    scores[me] += out.made;
    if (scores[me] >= TARGET) { out.winner = me; out.text = `${scores[me]} points to ${scores[1 - me]}`; }
    out.refill = before.filter(i => i).length - out.made <= 1;
    return out;
  }
  out.respot = pots.map(e => e.a); out.state.turn = 1 - me;
  if (out.foul) {
    const lost = state.breaking ? 2 : 1;
    scores[me] -= lost; out.text = `${lost} point${lost > 1 ? 's' : ''} lost`;
    if (scratch) out.hand = 'kitchen';                       // otherwise the cue ball is played where it lies
  } else if (pots.length) out.text = state.breaking ? 'Balls potted on the break go back' : 'Not the called pocket';
  return out;
}

/** Put balls back after a shot as the outcome says. Returns where the cue ball may be placed. */
export function tidy(world: World, r: Outcome): Hand {
  for (const id of r.respot) world.spot(id);
  return r.refill && world.refill() ? 'kitchen' : r.hand;
}
