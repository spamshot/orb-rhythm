/** Game rules run by the TV: when orbs appear, what counts as a hit, and scoring. Pure, so it is testable. */

import { isInside, LM, type Point } from '../src/game.ts';
import { MIN_SPEED, PUNCH_SPOTS } from '../src/punch.ts';
import type { PoseMessage } from './protocol.ts';

export const BPM = 90;
export const BEAT_MS = 60000 / BPM;
/** One orb every this many beats. Higher is easier. */
export const BEATS_PER_ORB = 5;
/** How long an orb is visible before its beat. */
export const LEAD_MS = 1500;
export const PERFECT_MS = 120;
export const GOOD_MS = 300;
/** Extra wait before calling a miss, so a hit still on the network is not thrown away. */
export const NETWORK_GRACE_MS = 350;
/** In shoulder widths. */
export const HIT_RADIUS = 0.4;
export const DEFAULT_HIP_Y = 1.3;
/** Every this many targets is a box, worth double. */
export const BOX_EVERY = 4;

export type Kind = 'balloon' | 'box';
export type Orb = Point & { id: number; beatAt: number; kind: Kind };
export type Grade = 'perfect' | 'good';

/** Orbs land on the beat and never lower than the hips. */
export function makeOrb(id: number, firstBeatAt: number, hipY: number, random: () => number = Math.random): Orb {
  const spot = PUNCH_SPOTS[Math.floor(random() * PUNCH_SPOTS.length)];
  const kind = id % BOX_EVERY === BOX_EVERY - 1 ? 'box' : 'balloon';
  return { id, kind, beatAt: firstBeatAt + id * BEAT_MS * BEATS_PER_ORB, x: spot.x, y: Math.min(spot.y, hipY - HIT_RADIUS) };
}

export function hipY(pose: PoseMessage): number | null {
  const left = pose.joints[LM.leftHip];
  const right = pose.joints[LM.rightHip];
  return left && right ? (left.y + right.y) / 2 : null;
}

export const HANDS = [
  { side: 'left', wrist: LM.leftWrist },
  { side: 'right', wrist: LM.rightWrist },
] as const;

/** The hands that are on the target, and punching if punch mode is on. */
function touching(orb: Orb, pose: PoseMessage) {
  // The glove is drawn on the wrist, so that is what has to reach the target.
  return HANDS.filter(({ side, wrist }) => {
    const hand = pose.joints[wrist];
    return hand !== undefined && isInside(hand, orb, HIT_RADIUS) && (!pose.punchMode || pose.punched[side]);
  }).map(({ side }) => side);
}

/** The hands that score: in punch mode the punch also has to be fast enough. */
export const handsOn = (orb: Orb, pose: PoseMessage) =>
  touching(orb, pose).filter((side) => !pose.punchMode || pose.speed[side] >= MIN_SPEED);

/** True when a punch reached the target in time but was too slow to score. */
export const isTooSlow = (orb: Orb, pose: PoseMessage, at: number): boolean =>
  Math.abs(at - orb.beatAt) <= GOOD_MS && touching(orb, pose).length > 0 && handsOn(orb, pose).length === 0;

/** `at` is when the frame was taken, on the TV's clock. Returns null if this is not a hit. */
export function judge(orb: Orb, pose: PoseMessage, at: number): Grade | null {
  const off = Math.abs(at - orb.beatAt);
  if (off > GOOD_MS || handsOn(orb, pose).length === 0) return null;
  return off <= PERFECT_MS ? 'perfect' : 'good';
}

export const isMissed = (orb: Orb, now: number): boolean => now > orb.beatAt + GOOD_MS + NETWORK_GRACE_MS;

export type Score = { points: number; combo: number; bestCombo: number; hits: number; misses: number };

export const newScore = (): Score => ({ points: 0, combo: 0, bestCombo: 0, hits: 0, misses: 0 });

export function addResult(score: Score, result: Grade | 'miss', kind: Kind = 'balloon'): Score {
  if (result === 'miss') return { ...score, combo: 0, misses: score.misses + 1 };
  const combo = score.combo + 1;
  // Every 10 hits in a row raises the multiplier, up to 4x.
  const multiplier = Math.min(4, 1 + Math.floor(combo / 10));
  return {
    ...score,
    combo,
    bestCombo: Math.max(score.bestCombo, combo),
    hits: score.hits + 1,
    points: score.points + (result === 'perfect' ? 100 : 50) * multiplier * (kind === 'box' ? 2 : 1),
  };
}

/**
 * Estimates phone time minus TV time from one ping. Assumes the trip each way took equally long.
 */
export function clockOffset(sentAt: number, phoneTime: number, receivedAt: number): number {
  return phoneTime - (sentAt + receivedAt) / 2;
}
