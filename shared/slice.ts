/**
 * Syrup Slice rules, run by the TV: pancakes and waffles are tossed up and the player swipes through
 * them. Pure, so it is testable. Positions are in shoulder widths from mid-shoulders, Y down.
 */

import type { Point } from '../src/game.ts';
import type { Score } from './rules.ts';

export const ROUND_MS = 60_000;
/** Quiet time before the first toss. */
export const READY_MS = 1500;
export const ITEM_RADIUS = 0.45;
/**
 * How fast a hand must move to cut, in shoulder widths per second. In recordings of standing in guard
 * the wrists stayed under 1 nine times in ten.
 */
export const SLICE_SPEED = 2.5;
/** Faster than this is the tracker jumping, not the player. */
export const GLITCH_SPEED = 25;
/** The hand's speed is measured over about this long, which evens out tracking noise. */
const SPAN_MS = 80;
/** Older hand positions are forgotten, so a lost hand does not cut a line across the screen. */
const STALE_MS = 250;
/** Tossed from just off the bottom of the screen. */
export const FLOOR_Y = 3.2;
export const POINTS = 10;
export const BURNT_PENALTY = 50;
/** No burnt ones this early in a round. */
const BURNT_AFTER_MS = 8000;
const BURNT_CHANCE = 0.18;

export type Food = 'pancake' | 'waffle' | 'burnt';
export type Item = {
  id: number;
  food: Food;
  tossedAt: number;
  /** Where it starts, and how it moves: per second, and per second per second. */
  x: number;
  vx: number;
  vy: number;
  gravity: number;
};

/** One hand's recent positions, oldest first. */
export type Blade = (Point & { t: number })[];

export function position(item: Item, now: number): Point {
  const s = (now - item.tossedAt) / 1000;
  return { x: item.x + item.vx * s, y: FLOOR_Y + item.vy * s + (item.gravity * s * s) / 2 };
}

/** True once it has fallen back off the bottom. */
export const isDropped = (item: Item, now: number): boolean =>
  (now - item.tossedAt) / 1000 > -item.vy / item.gravity && position(item, now).y > FLOOR_Y;

/** An arc that peaks within reach, between head and chest height. */
export function toss(id: number, now: number, random: () => number = Math.random, burnt = false): Item {
  const x = (random() * 2 - 1) * 1.6;
  const peakX = (random() * 2 - 1) * 1.4;
  const peakY = -1.1 + random() * 1.1;
  const seconds = 1.2 + random() * 0.3;
  const gravity = (2 * (FLOOR_Y - peakY)) / (seconds * seconds);
  const food: Food = burnt ? 'burnt' : random() < 0.5 ? 'pancake' : 'waffle';
  return { id, food, tossedAt: now, x, vx: (peakX - x) / seconds, vy: -gravity * seconds, gravity };
}

/** The next wave: how many, and how long until the one after. Gets busier as the round goes on. */
export function wave(elapsed: number, random: () => number = Math.random) {
  const heat = Math.min(1, elapsed / ROUND_MS);
  const count = 1 + Math.floor(random() * (1 + heat * 2));
  const burnt = elapsed > BURNT_AFTER_MS && random() < BURNT_CHANCE;
  return { count, burnt, wait: 2000 - heat * 800 };
}

/** Adds a position to a hand, keeping only what is needed to measure its speed. */
export function follow(blade: Blade, hand: Point | undefined, t: number): Blade {
  const recent = blade.filter((p) => t - p.t <= STALE_MS);
  if (!hand) return recent;
  return [...recent, { x: hand.x, y: hand.y, t }];
}

/** The stretch the hand has just cut along, or null if it is not moving fast enough. */
export function swipe(blade: Blade): { from: Point; to: Point } | null {
  const to = blade.at(-1);
  if (!to) return null;
  // The newest position that is at least SPAN_MS old, or the oldest there is.
  const from = blade.findLast((p) => to.t - p.t >= SPAN_MS) ?? blade[0];
  const seconds = (to.t - from.t) / 1000;
  if (seconds <= 0) return null;
  const speed = Math.hypot(to.x - from.x, to.y - from.y) / seconds;
  return speed >= SLICE_SPEED && speed <= GLITCH_SPEED ? { from, to } : null;
}

/** Whether a straight stroke passes through a circle. */
export function crosses(from: Point, to: Point, centre: Point, radius = ITEM_RADIUS): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = dx * dx + dy * dy;
  const along = length === 0 ? 0 : ((centre.x - from.x) * dx + (centre.y - from.y) * dy) / length;
  const t = Math.max(0, Math.min(1, along));
  return Math.hypot(from.x + dx * t - centre.x, from.y + dy * t - centre.y) <= radius;
}

export function addSlice(score: Score, food: Food): Score {
  if (food === 'burnt') {
    return { ...score, combo: 0, points: Math.max(0, score.points - BURNT_PENALTY), misses: score.misses + 1 };
  }
  const combo = score.combo + 1;
  // Every 10 in a row raises the multiplier, up to 4x.
  const multiplier = Math.min(4, 1 + Math.floor(combo / 10));
  return {
    ...score,
    combo,
    bestCombo: Math.max(score.bestCombo, combo),
    hits: score.hits + 1,
    points: score.points + POINTS * multiplier,
  };
}

/** Letting a burnt one fall is right; letting food fall ends the combo. */
export const addDrop = (score: Score, food: Food): Score =>
  food === 'burnt' ? score : { ...score, combo: 0, misses: score.misses + 1 };
