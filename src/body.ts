/** Converts screen landmarks to body coordinates, so the TV does not care about distance or phone size. */

import { BONES, LM, midpoint, shoulderWidth, toPoint, type Point, type Size } from './game.ts';

export type Anchor = { mid: Point; unit: number };

/** How fast the origin and scale follow the player. Lower is steadier. */
const FOLLOW = 0.2;
/** Scale follows more slowly: it should only change as the player steps nearer or further. */
const FOLLOW_SIZE = 0.05;
const JOINTS = [...new Set(BONES.flat())];

/**
 * `flip` mirrors left and right, for the back camera, so the figure on the TV moves like a mirror.
 * Without visible shoulders there are no joints, and the last anchor is kept.
 */
export function toBody(
  landmarks: number[], size: Size, previous: Anchor | null, flip: boolean, depths: number[] = [],
) {
  const joints: Record<number, Point> = {};
  const mid = midpoint(landmarks, LM.leftShoulder, LM.rightShoulder, size);
  const width = shoulderWidth(landmarks, depths, size);
  if (!mid || !width) return { joints, anchor: previous };
  const follow = (from: number, to: number, share = FOLLOW) => from + (to - from) * share;
  const anchor: Anchor = previous
    ? {
        mid: { x: follow(previous.mid.x, mid.x), y: follow(previous.mid.y, mid.y) },
        unit: follow(previous.unit, width, FOLLOW_SIZE),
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
