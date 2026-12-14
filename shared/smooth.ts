/**
 * Steadies the figure drawn on the TV. A "One Euro" filter: a joint that is barely moving is smoothed
 * heavily, and the faster it moves the less it is smoothed, so punches are not slowed down.
 * Scoring uses the unsmoothed joints.
 */

import type { Joints } from './protocol.ts';

/** Smoothing at rest, in Hz. Lower is steadier. */
const REST_CUTOFF = 0.8;
/** How quickly smoothing gives way as speed rises. */
const SPEED_WEIGHT = 1.5;
const SPEED_CUTOFF = 1;
/** A joint the camera briefly loses stays put this long, so limbs do not flicker. */
const HOLD_MS = 250;

type State = { x: number; y: number; vx: number; vy: number; t: number };

const blend = (cutoff: number, seconds: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * seconds));

export function smoother() {
  const states = new Map<number, State>();

  /** `t` is when the frame was taken, in ms. */
  return (joints: Joints, t: number): Joints => {
    for (const [key, point] of Object.entries(joints)) {
      const index = Number(key);
      const last = states.get(index);
      const seconds = last ? (t - last.t) / 1000 : 0;
      if (!last || seconds <= 0 || seconds > 1) {
        states.set(index, { ...point, vx: 0, vy: 0, t });
        continue;
      }
      const a = blend(SPEED_CUTOFF, seconds);
      const vx = last.vx + a * ((point.x - last.x) / seconds - last.vx);
      const vy = last.vy + a * ((point.y - last.y) / seconds - last.vy);
      const b = blend(REST_CUTOFF + SPEED_WEIGHT * Math.hypot(vx, vy), seconds);
      states.set(index, { x: last.x + b * (point.x - last.x), y: last.y + b * (point.y - last.y), vx, vy, t });
    }

    const steady: Joints = {};
    for (const [index, state] of states) {
      if (t - state.t <= HOLD_MS) steady[index] = { x: state.x, y: state.y };
      else states.delete(index);
    }
    return steady;
  };
}
