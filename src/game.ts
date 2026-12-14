/** Pure hit-target logic, in screen pixels. No React or native imports, so it is easy to test. */

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };

export const LM = {
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
} as const;

export const BONES: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
];

const MIN_LIKELIHOOD = 0.6;
const TORSO_METERS = 0.5;
const TORSO_PER_SHOULDER = 1.3;

export function toPoint(landmarks: number[], index: number, size: Size): Point | null {
  const i = index * 3;
  if (landmarks.length < i + 3 || landmarks[i + 2] < MIN_LIKELIHOOD) return null;
  return { x: landmarks[i] * size.width, y: landmarks[i + 1] * size.height };
}

export function isInside(point: Point, target: Point, radius: number): boolean {
  return Math.hypot(point.x - target.x, point.y - target.y) <= radius;
}

/** Offsets from the middle of the shoulders, in shoulder widths. Negative y is up. */
const SPOTS: Point[] = [
  { x: -1.7, y: -0.2 },
  { x: 1.7, y: -0.2 },
  { x: -1.2, y: -1.3 },
  { x: 1.2, y: -1.3 },
  { x: -1.4, y: 0.8 },
  { x: 1.4, y: 0.8 },
];

/**
 * Picks a reachable spot for the next target that no wrist is already touching.
 * Returns null when the shoulders are not visible or every spot is occupied.
 */
export function nextTarget(
  landmarks: number[],
  size: Size,
  radius: number,
  previous: Point | null,
  random: () => number = Math.random,
  spots: Point[] = SPOTS,
): Point | null {
  const left = toPoint(landmarks, LM.leftShoulder, size);
  const right = toPoint(landmarks, LM.rightShoulder, size);
  if (!left || !right) return null;

  const mid = { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 };
  const unit = Math.hypot(left.x - right.x, left.y - right.y);
  const wrists = wristPoints(landmarks, size);

  // The whole circle stays above the hips. If they are out of view, guess from the shoulders.
  const hips = midpoint(landmarks, LM.leftHip, LM.rightHip, size);
  const floor = Math.min(hips ? hips.y : mid.y + unit * TORSO_PER_SHOULDER, size.height) - radius;

  const open = spots.map((spot) => ({
    x: clamp(mid.x + spot.x * unit, radius, size.width - radius),
    y: clamp(mid.y + spot.y * unit, radius, floor),
  })).filter(
    (p) =>
      !wrists.some((w) => isInside(w, p, radius * 1.5)) &&
      !(previous && isInside(p, previous, radius)),
  );

  if (open.length === 0) return null;
  return open[Math.floor(random() * open.length)];
}

export function midpoint(landmarks: number[], a: number, b: number, size: Size): Point | null {
  const first = toPoint(landmarks, a, size);
  const second = toPoint(landmarks, b, size);
  return first && second ? { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 } : null;
}

/**
 * Rough distance from the camera in metres, from how long the shoulder-to-hip line looks.
 * Assumes an average adult torso, so expect it to be off by 15% or so.
 */
export function estimateDistance(landmarks: number[], size: Size, focal: number): number | null {
  const shoulders = midpoint(landmarks, LM.leftShoulder, LM.rightShoulder, size);
  const hips = midpoint(landmarks, LM.leftHip, LM.rightHip, size);
  if (!shoulders || !hips || !(focal > 0)) return null;
  const torso = Math.hypot(shoulders.x - hips.x, shoulders.y - hips.y);
  return torso > 0 ? (TORSO_METERS * focal * size.height) / torso : null;
}

export function wristPoints(landmarks: number[], size: Size): Point[] {
  return [LM.leftWrist, LM.rightWrist]
    .map((i) => toPoint(landmarks, i, size))
    .filter((p): p is Point => p !== null);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Shoulder width in view pixels, including how much nearer one shoulder is than the other. Measuring
 * only what the camera sees would shrink it whenever the player turns into a boxing stance.
 * `depths` are fractions of the view width.
 */
export function shoulderWidth(landmarks: number[], depths: number[], size: Size): number | null {
  const left = toPoint(landmarks, LM.leftShoulder, size);
  const right = toPoint(landmarks, LM.rightShoulder, size);
  if (!left || !right) return null;
  const deep = ((depths[LM.leftShoulder] ?? 0) - (depths[LM.rightShoulder] ?? 0)) * size.width;
  return Math.hypot(left.x - right.x, left.y - right.y, deep);
}
