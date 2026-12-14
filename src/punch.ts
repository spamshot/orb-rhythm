/**
 * Punch detection from what the camera sees on screen. As a fist comes toward the camera the forearm
 * looks shorter and the elbow lifts. The estimated depth of a raised fist is too noisy to use: tuned on
 * recordings in which it swung by more than a shoulder width while the player stood in guard.
 */

import { LM, shoulderWidth, toPoint, type Point, type Size } from './game.ts';

/** An arm in guard reads about 1.7 and a punch 1.0 or less, in shoulder widths. */
export const PUNCH_AT = 1.1;
/** How far the reading must fall within the window, so easing the arm out is not a punch. */
export const MIN_FALL = 0.5;
/** The arm must come back to this before it can punch again, so one swing counts once. */
export const REARM_AT = 1.3;
/** A wrist further than this below its shoulder is a lowered arm, not a punch. */
export const MAX_HEIGHT = 0.8;
/**
 * A punch slower than this does not score. In shoulder widths of `extend` per second; recorded
 * everyday punches ran from 2.6 to 15, mostly 4 to 8. Raise it to demand harder punches.
 */
export const MIN_SPEED = 3.5;
const WINDOW_MS = 350;
/** Shortest time a speed is measured over, so two close frames cannot exaggerate it. */
const MIN_SPAN_MS = 60;
/** How long a punch still counts after it was detected. */
const HOLD_MS = 300;

export type Side = 'left' | 'right';
export const SIDES: Side[] = ['left', 'right'];

/** Closer in than the touch spots: a punch angled toward the phone does not travel far sideways. */
export const PUNCH_SPOTS: Point[] = [
  { x: -1.0, y: -0.7 },
  { x: 1.0, y: -0.7 },
  { x: -1.15, y: -0.05 },
  { x: 1.15, y: -0.05 },
  { x: -1.0, y: 0.6 },
  { x: 1.0, y: 0.6 },
];

const ARM = {
  left: { shoulder: LM.leftShoulder, elbow: LM.leftElbow, wrist: LM.leftWrist },
  right: { shoulder: LM.rightShoulder, elbow: LM.rightElbow, wrist: LM.rightWrist },
};

/**
 * extend: how long the forearm looks plus how far the elbow hangs below the shoulder. Small means the
 * arm points at the camera. height: wrist below its shoulder. Both in shoulder widths.
 */
export type Reading = { extend: number; height: number };

export function readArm(landmarks: number[], depths: number[], size: Size, side: Side): Reading | null {
  const { shoulder, elbow, wrist } = ARM[side];
  const base = toPoint(landmarks, shoulder, size);
  const bend = toPoint(landmarks, elbow, size);
  const hand = toPoint(landmarks, wrist, size);
  const unit = shoulderWidth(landmarks, depths, size);
  if (!unit || !base || !bend || !hand) return null;

  return {
    extend: (Math.hypot(hand.x - bend.x, hand.y - bend.y) + (bend.y - base.y)) / unit,
    height: (hand.y - base.y) / unit,
  };
}

export type Arm = {
  /** The last raw readings, for ignoring a one-frame glitch. */
  recent: number[];
  history: { t: number; extend: number }[];
  armed: boolean;
  punchedAt: number | null;
  /** How fast the last punch was. */
  speed: number;
};

export const newArm = (): Arm => ({ recent: [], history: [], armed: true, punchedAt: null, speed: 0 });

/** Adds one reading to an arm and notes whether it completes a punch. */
export function track(arm: Arm, reading: Reading | null, now: number): Arm {
  const history = arm.history.filter((s) => now - s.t <= WINDOW_MS);
  if (reading === null) return { ...arm, history };

  const recent = [...arm.recent.slice(-2), reading.extend];
  const extend = [...recent].sort((a, b) => a - b)[Math.floor(recent.length / 2)];
  const armed = arm.armed || extend >= REARM_AT;
  const punch =
    armed &&
    extend <= PUNCH_AT &&
    reading.height <= MAX_HEIGHT &&
    history.some((s) => s.extend - extend >= MIN_FALL);

  return {
    recent,
    history: [...history, { t: now, extend }],
    armed: armed && !punch,
    punchedAt: punch ? now : arm.punchedAt,
    speed: punch
      ? Math.max(...history.map((s) => ((s.extend - extend) * 1000) / Math.max(now - s.t, MIN_SPAN_MS)))
      : arm.speed,
  };
}

export const hasPunched = (arm: Arm, now: number): boolean =>
  arm.punchedAt !== null && now - arm.punchedAt <= HOLD_MS;
