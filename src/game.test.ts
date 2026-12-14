import assert from 'node:assert/strict';
import { test } from 'node:test';

import { LM, estimateDistance, isInside, nextTarget, toPoint, wristPoints } from './game.ts';

const size = { width: 1000, height: 2000 };
const radius = 60;

function pose(points: Record<number, [number, number, number?]>): number[] {
  const landmarks = new Array(33 * 3).fill(0);
  for (const [index, [x, y, likelihood = 1]] of Object.entries(points)) {
    landmarks.splice(Number(index) * 3, 3, x, y, likelihood);
  }
  return landmarks;
}

const shoulders = {
  [LM.leftShoulder]: [0.4, 0.4],
  [LM.rightShoulder]: [0.6, 0.4],
} as Record<number, [number, number]>;

test('toPoint scales to pixels and rejects unsure or missing landmarks', () => {
  assert.deepEqual(toPoint(pose({ 15: [0.5, 0.25] }), 15, size), { x: 500, y: 500 });
  assert.equal(toPoint(pose({ 15: [0.5, 0.25, 0.2] }), 15, size), null);
  assert.equal(toPoint([], 15, size), null);
});

test('isInside includes the edge of the circle', () => {
  assert.equal(isInside({ x: 60, y: 0 }, { x: 0, y: 0 }, radius), true);
  assert.equal(isInside({ x: 61, y: 0 }, { x: 0, y: 0 }, radius), false);
});

test('nextTarget needs both shoulders', () => {
  assert.equal(nextTarget([], size, radius, null), null);
  assert.equal(nextTarget(pose({ 11: [0.4, 0.4] }), size, radius, null), null);
});

test('nextTarget stays on screen, avoids wrists and does not repeat', () => {
  const landmarks = pose({ ...shoulders, [LM.leftWrist]: [0.16, 0.38] });
  let previous = null;
  for (let i = 0; i < 100; i++) {
    const target = nextTarget(landmarks, size, radius, previous, () => (i % 10) / 10);
    assert.ok(target);
    assert.ok(target.x >= radius && target.x <= size.width - radius);
    assert.ok(target.y >= radius && target.y <= size.height - radius);
    for (const wrist of wristPoints(landmarks, size)) {
      assert.equal(isInside(wrist, target, radius), false);
    }
    if (previous) assert.equal(isInside(target, previous, radius), false);
    previous = target;
  }
});

test('targets stay above the hips, or above where the hips should be', () => {
  const withHips = pose({ ...shoulders, [LM.leftHip]: [0.43, 0.5], [LM.rightHip]: [0.57, 0.5] });
  for (const [landmarks, hipY] of [[withHips, 1000], [pose(shoulders), 800 + 200 * 1.3]] as const) {
    for (let i = 0; i < 10; i++) {
      const target = nextTarget(landmarks, size, radius, null, () => i / 10);
      assert.ok(target && target.y + radius <= hipY + 1e-9);
    }
  }
});

test('estimateDistance shrinks as the torso looks bigger and needs the hips', () => {
  const torso = (hipY: number) =>
    pose({ ...shoulders, [LM.leftHip]: [0.4, hipY], [LM.rightHip]: [0.6, hipY] });
  assert.equal(estimateDistance(torso(0.6), size, 0.8), 2);
  assert.equal(estimateDistance(torso(0.8), size, 0.8), 1);
  assert.equal(estimateDistance(pose(shoulders), size, 0.8), null);
  assert.equal(estimateDistance(torso(0.6), size, 0), null);
});
