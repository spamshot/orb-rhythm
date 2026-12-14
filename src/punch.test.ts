import assert from 'node:assert/strict';
import { test } from 'node:test';

import { LM } from './game.ts';
import { hasPunched, newArm, readArm, track, type Arm } from './punch.ts';

const size = { width: 1000, height: 2000 };

/** Each step is [time, reach, height]; a null reach is a frame where the arm was not seen. */
function run(steps: [number, number | null, number?][]): Arm {
  return steps.reduce(
    (arm, [t, reach, height = 0]) => track(arm, reach === null ? null : { reach, height }, t),
    newArm(),
  );
}

test('readArm measures the wrist against its shoulder in shoulder widths', () => {
  const landmarks = new Array(33 * 3).fill(0);
  const depths = new Array(33).fill(0);
  landmarks.splice(LM.leftShoulder * 3, 3, 0.4, 0.4, 1);
  landmarks.splice(LM.rightShoulder * 3, 3, 0.6, 0.4, 1);
  landmarks.splice(LM.leftWrist * 3, 3, 0.3, 0.4, 1);
  depths[LM.leftWrist] = -0.2;

  const reading = readArm(landmarks, depths, size, 'left')!;
  assert.ok(Math.abs(reading.reach - 1) < 1e-9);
  assert.equal(reading.height, 0);
  assert.equal(readArm(landmarks, depths, size, 'right'), null);
  assert.equal(readArm(landmarks, [], size, 'left'), null);
});

test('a quick extension is a punch', () => {
  const arm = run([[0, 0.3], [50, 0.5], [100, 1.1]]);
  assert.equal(hasPunched(arm, 100), true);
  assert.equal(hasPunched(arm, 500), false);
});

test('holding the arm out or easing it out slowly is not a punch', () => {
  assert.equal(run([[0, 1.1], [50, 1.1], [100, 1.15]]).punchedAt, null);
  const slow = Array.from({ length: 20 }, (_, i): [number, number] => [i * 100, 0.2 + i * 0.05]);
  assert.equal(run(slow).punchedAt, null);
});

test('one extension counts once, and missing frames are ignored', () => {
  const arm = run([[0, 0.3], [50, null], [100, 1.1], [150, 1.3], [200, 1.4]]);
  assert.equal(arm.punchedAt, 100);
});

test('raising or dropping the arm is not a punch, even if the depth jumps', () => {
  assert.equal(run([[0, 0.3, 1.2], [50, 0.6, 0.4], [100, 0.9, -0.5]]).punchedAt, null);
  assert.equal(run([[0, 0.3, -0.5], [100, 0.9, 1.0]]).punchedAt, null);
});
