/**
 * Punch detection: a fist that moves quickly toward the camera, measured against its own shoulder.
 * Depth from a single camera is an estimate, so these thresholds need tuning on a real phone.
 */

import { LM, toPoint, type Point, type Size } from './game.ts';

/** How far in front of the shoulder the wrist must end up, in shoulder widths. */
export const MIN_REACH = 0.8;
/** How much the reach must grow within the window, in shoulder widths. */
export const MIN_RISE = 0.45;
/** A punch must move forward at least this many times as far as it moves up or down. */
export const FORWARD_PER_VERTICAL = 1;
const WINDOW_MS = 350;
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
  left: { shoulder: LM.leftShoulder, wrist: LM.leftWrist },
  right: { shoulder: LM.rightShoulder, wrist: LM.rightWrist },
};

/** reach: wrist ahead of its shoulder. height: wrist below its shoulder. Both in shoulder widths. */
export type Reading = { reach: number; height: number };

export function readArm(landmarks: number[], depths: number[], size: Size, side: Side): Reading | null {
  const left = toPoint(landmarks, LM.leftShoulder, size);
  const right = toPoint(landmarks, LM.rightShoulder, size);
  const { shoulder, wrist } = ARM[side];
  const hand = toPoint(landmarks, wrist, size);
  const base = toPoint(landmarks, shoulder, size);
  if (!left || !right || !hand || !base || depths.length <= wrist) return null;

  const unit = Math.hypot(left.x - right.x, left.y - right.y);
  if (unit === 0) return null;
  return { reach: ((depths[shoulder] - depths[wrist]) * size.width) / unit, height: (hand.y - base.y) / unit };
}

export type Arm = { history: (Reading & { t: number })[]; punchedAt: number | null };

export const newArm = (): Arm => ({ history: [], punchedAt: null });

/** Adds one reading to an arm and notes whether it completes a punch. */
export function track(arm: Arm, reading: Reading | null, now: number): Arm {
  const history = arm.history.filter((s) => now - s.t <= WINDOW_MS);
  if (reading === null) return { history, punchedAt: arm.punchedAt };

  const { reach, height } = reading;
  const thrust = reach >= MIN_REACH && history.some((s) => {
    const forward = reach - s.reach;
    // Raising or dropping an arm also shifts the depth estimate, so require mostly forward travel.
    return forward >= MIN_RISE && forward >= Math.abs(height - s.height) * FORWARD_PER_VERTICAL;
  });
  const sample = { t: now, reach, height };
  // Clear the history after a punch so one long extension is not counted twice.
  return thrust
    ? { history: [sample], punchedAt: now }
    : { history: [...history, sample], punchedAt: arm.punchedAt };
}

export const hasPunched = (arm: Arm, now: number): boolean =>
  arm.punchedAt !== null && now - arm.punchedAt <= HOLD_MS;
