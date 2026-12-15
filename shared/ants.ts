/**
 * Picnic Defense rules, run by the TV: ants march along an S-shaped path to the picnic and the player
 * punches them before they get there. Pure, so it is testable. Positions are in shoulder widths from
 * mid-shoulders, Y down.
 */

import type { Point } from '../src/game.ts';
import type { Side } from '../src/punch.ts';
import type { Score } from './rules.ts';

/**
 * From the nest to the picnic. All three runs are within reach, and none is so low that a punch there
 * would read as a lowered arm.
 */
export const PATH: Point[] = [
  { x: 3.4, y: -1.2 },
  { x: -1.7, y: -1.2 },
  { x: -1.7, y: -0.3 },
  { x: 1.7, y: -0.3 },
  { x: 1.7, y: 0.6 },
  { x: -2.7, y: 0.6 },
];
/** How close a fist has to land. */
export const PUNCH_RADIUS = 0.45;
/** Ants that may reach the picnic before the game is over. */
export const LIVES = 5;
/** Quiet time before the first wave, and between waves. */
export const BREAK_MS = 3000;

export type AntKind = 'worker' | 'red' | 'blue' | 'runner' | 'soldier';
/** A punch an ant still needs: from either glove, or from one in particular. */
export type Need = Side | 'any';
/** The left glove is red and the right one blue. A soldier needs one punch from each, in either order. */
export const ANTS: Record<AntKind, { speed: number; needs: Need[]; points: number }> = {
  worker: { speed: 0.6, needs: ['any'], points: 10 },
  red: { speed: 0.6, needs: ['left'], points: 15 },
  blue: { speed: 0.6, needs: ['right'], points: 15 },
  runner: { speed: 0.95, needs: ['any'], points: 15 },
  soldier: { speed: 0.45, needs: ['left', 'right'], points: 30 },
};

export type Ant = {
  id: number;
  kind: AntKind;
  bornAt: number;
  /** Shoulder widths per second. */
  speed: number;
  /** Punches still needed. */
  needs: Need[];
  /** The last punch that landed, so one punch counts once. */
  hitBy: number;
};

export type Field = {
  wave: number;
  lives: number;
  ants: Ant[];
  /** Still to leave the nest, in the order they will. */
  waiting: { kind: AntKind; at: number; speed: number }[];
  /** When the next wave starts, or null while one is on its way. */
  nextWaveAt: number | null;
  nextId: number;
};

export const newField = (now: number): Field =>
  ({ wave: 0, lives: LIVES, ants: [], waiting: [], nextWaveAt: now + BREAK_MS, nextId: 0 });

const LEGS = PATH.slice(1).map((to, i) => {
  const from = PATH[i];
  return { from, to, length: Math.hypot(to.x - from.x, to.y - from.y) };
});
export const PATH_LENGTH = LEGS.reduce((sum, leg) => sum + leg.length, 0);

/** The point a distance along the path, and which way the path runs there. */
export function pointAt(distance: number): Point & { angle: number } {
  let left = Math.max(0, Math.min(PATH_LENGTH, distance));
  let leg = LEGS[0];
  for (leg of LEGS) {
    if (left <= leg.length) break;
    left -= leg.length;
  }
  const t = Math.min(1, left / leg.length);
  return {
    x: leg.from.x + (leg.to.x - leg.from.x) * t,
    y: leg.from.y + (leg.to.y - leg.from.y) * t,
    angle: Math.atan2(leg.to.y - leg.from.y, leg.to.x - leg.from.x),
  };
}

export const walked = (ant: Ant, now: number): number => (ant.speed * Math.max(0, now - ant.bornAt)) / 1000;

/** The order ants leave the nest in. Ones not met yet are plain workers. */
const ORDER: AntKind[] = ['worker', 'red', 'blue', 'soldier', 'worker', 'blue', 'red', 'runner'];
const FROM_WAVE: Partial<Record<AntKind, number>> = { soldier: 2, runner: 3 };

/** The ants of one wave. Each wave is bigger, closer together and a little faster. */
export function waveAnts(wave: number, now: number): Field['waiting'] {
  const count = 4 + wave * 2;
  const gap = Math.max(700, 1800 - wave * 100);
  const faster = Math.min(1.8, 1 + (wave - 1) * 0.08);
  return Array.from({ length: count }, (_, i) => {
    const next = ORDER[i % ORDER.length];
    const kind: AntKind = wave >= (FROM_WAVE[next] ?? 1) ? next : 'worker';
    return { kind, at: now + i * gap, speed: ANTS[kind].speed * faster };
  });
}

/**
 * Moves the game on: starts waves, lets ants out and counts those that reached the picnic.
 * `cleared` is the number of a wave that has just ended with the picnic still standing.
 */
export function advance(field: Field, now: number): { field: Field; leaked: number; cleared: number | null } {
  if (field.lives <= 0) return { field, leaked: 0, cleared: null };
  let { wave, waiting, nextWaveAt, nextId } = field;

  if (nextWaveAt !== null && now >= nextWaveAt) {
    wave += 1;
    waiting = waveAnts(wave, now);
    nextWaveAt = null;
  }

  const due = waiting.filter((w) => now >= w.at);
  const born = due.map((w) => ({
    id: nextId++, kind: w.kind, bornAt: w.at, speed: w.speed, needs: ANTS[w.kind].needs, hitBy: -1,
  }));
  waiting = waiting.filter((w) => now < w.at);

  const all = [...field.ants, ...born];
  const ants = all.filter((ant) => walked(ant, now) < PATH_LENGTH);
  const leaked = all.length - ants.length;
  const lives = Math.max(0, field.lives - leaked);

  let cleared: number | null = null;
  if (nextWaveAt === null && waiting.length === 0 && ants.length === 0 && lives > 0) {
    cleared = wave;
    nextWaveAt = now + BREAK_MS;
  }
  return { field: { wave, lives, ants, waiting, nextWaveAt, nextId }, leaked, cleared };
}

/**
 * Lands a glove's punch at a spot. `punch` numbers the swing: an ant is only hit once by each. `struck`
 * lists every ant it reached, with what it still needs. `wrong` means this glove did nothing to it.
 */
export function punchAt(field: Field, fist: Point, side: Side, punch: number, now: number) {
  const struck: (Ant & Point & { wrong: boolean })[] = [];
  const ants = field.ants.flatMap((ant) => {
    const at = pointAt(walked(ant, now));
    if (ant.hitBy === punch || Math.hypot(at.x - fist.x, at.y - fist.y) > PUNCH_RADIUS) return [ant];
    const met = ant.needs.findIndex((need) => need === 'any' || need === side);
    const hurt = { ...ant, needs: ant.needs.filter((_, i) => i !== met), hitBy: punch };
    struck.push({ ...hurt, x: at.x, y: at.y, wrong: met < 0 });
    return hurt.needs.length > 0 ? [hurt] : [];
  });
  return { field: struck.length > 0 ? { ...field, ants } : field, struck };
}

export function addSquash(score: Score, kind: AntKind): Score {
  const combo = score.combo + 1;
  // Every 10 in a row raises the multiplier, up to 4x.
  const multiplier = Math.min(4, 1 + Math.floor(combo / 10));
  return {
    ...score,
    combo,
    bestCombo: Math.max(score.bestCombo, combo),
    hits: score.hits + 1,
    points: score.points + ANTS[kind].points * multiplier,
  };
}

export const addLeak = (score: Score, count: number): Score =>
  ({ ...score, combo: 0, misses: score.misses + count });

/** A bonus for getting through a wave. */
export const addWave = (score: Score, wave: number): Score => ({ ...score, points: score.points + wave * 50 });
