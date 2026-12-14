import assert from 'node:assert/strict';
import { test } from 'node:test';

import { LM } from './game.ts';
import { hasPunched, newArm, readArm, track, type Arm } from './punch.ts';

const size = { width: 1000, height: 2000 };

/** One reading every 33 ms; null is a frame where the arm was not seen. */
function run(values: (number | null)[], height = 0): { arm: Arm; punches: number } {
  let arm = newArm();
  let punches = 0;
  values.forEach((extend, i) => {
    arm = track(arm, extend === null ? null : { extend, height }, i * 33);
    if (arm.punchedAt === i * 33) punches++;
  });
  return { arm, punches };
}

const guard = [1.7, 1.7, 1.7, 1.7];
const swing = [1.2, 0.7, 0.5, 0.5];

test('readArm adds the forearm on screen to the elbow drop, in shoulder widths', () => {
  const landmarks = new Array(33 * 3).fill(0);
  const depths = new Array(33).fill(0);
  landmarks.splice(LM.leftShoulder * 3, 3, 0.4, 0.4, 1);
  landmarks.splice(LM.rightShoulder * 3, 3, 0.6, 0.4, 1);
  landmarks.splice(LM.leftElbow * 3, 3, 0.4, 0.5, 1);
  landmarks.splice(LM.leftWrist * 3, 3, 0.4, 0.4, 1);

  const reading = readArm(landmarks, depths, size, 'left')!;
  assert.ok(Math.abs(reading.extend - 2) < 1e-9);
  assert.equal(reading.height, 0);
  assert.equal(readArm(landmarks, depths, size, 'right'), null);
});

test('a swing from guard is one punch, held briefly', () => {
  const { arm, punches } = run([...guard, ...swing, 0.6, 0.4, 0.5]);
  assert.equal(punches, 1);
  assert.equal(hasPunched(arm, arm.punchedAt!), true);
  assert.equal(hasPunched(arm, arm.punchedAt! + 500), false);
});

test('a sharper swing measures faster', () => {
  const fast = run([...guard, 1.0, 0.5, 0.5]).arm.speed;
  const slow = run([...guard, 1.5, 1.35, 1.2, 1.05, 0.9]).arm.speed;
  assert.ok(fast > slow && slow > 0, `${fast} ${slow}`);
});

test('returning to guard allows the next punch', () => {
  assert.equal(run([...guard, ...swing, ...guard, ...swing]).punches, 2);
});

test('a shaking guard, a one-frame glitch and a slow extension are not punches', () => {
  assert.equal(run([1.7, 1.4, 1.8, 1.3, 1.7, 1.5, 1.8]).punches, 0);
  assert.equal(run([...guard, 0.4, ...guard]).punches, 0);
  assert.equal(run(Array.from({ length: 40 }, (_, i) => 1.7 - i * 0.03)).punches, 0);
});

test('a lowered arm is not a punch, and unseen frames are ignored', () => {
  assert.equal(run([...guard, ...swing], 1.2).punches, 0);
  assert.equal(run([...guard, null, ...swing]).punches, 1);
});
