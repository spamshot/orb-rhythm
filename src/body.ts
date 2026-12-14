/** Converts screen landmarks to body coordinates, so the TV does not care about distance or phone size. */

import { BONES, LM, midpoint, toPoint, type Point, type Size } from './game.ts';

export type Anchor = { mid: Point; unit: number };

/** How fast the origin and scale follow the player. Lower is steadier. */
const FOLLOW = 0.2;
const JOINTS = [...new Set(BONES.flat())];

/**
 * `flip` mirrors left and right, for the back camera, so the figure on the TV moves like a mirror.
 * Without visible shoulders there are no joints, and the last anchor is kept.
 */
export function toBody(landmarks: number[], size: Size, previous: Anchor | null, flip: boolean) {
  const joints: Record<number, Point> = {};
  const mid = midpoint(landmarks, LM.leftShoulder, LM.rightShoulder, size);
  const left = toPoint(landmarks, LM.leftShoulder, size);
  const right = toPoint(landmarks, LM.rightShoulder, size);
  if (!mid || !left || !right) return { joints, anchor: previous };

  const width = Math.hypot(left.x - right.x, left.y - right.y);
  if (width === 0) return { joints, anchor: previous };
  const follow = (from: number, to: number) => from + (to - from) * FOLLOW;
  const anchor: Anchor = previous
    ? {
        mid: { x: follow(previous.mid.x, mid.x), y: follow(previous.mid.y, mid.y) },
        unit: follow(previous.unit, width),
      }
    : { mid, unit: width };

  const round = (value: number) => Math.round(value * 1000) / 1000;
  for (const index of JOINTS) {
    const point = toPoint(landmarks, index, size);
    if (!point) continue;
    const x = (point.x - anchor.mid.x) / anchor.unit;
    joints[index] = { x: round(flip ? -x : x), y: round((point.y - anchor.mid.y) / anchor.unit) };
  }
  return { joints, anchor };
}
