import assert from 'node:assert/strict';
import { test } from 'node:test';

import { LM } from '../src/game.ts';
import type { PoseMessage } from './protocol.ts';
import {
  addResult, BEAT_MS, BEATS_PER_ORB, clockOffset, handsOn, HIT_RADIUS, isTooSlow, isMissed, judge, makeOrb, newScore, type Orb,
} from './rules.ts';

const orb: Orb = { id: 0, beatAt: 10000, x: 1, y: 0, kind: 'balloon' };

function pose(punched = true, punchMode = true, x = 1, speed = 6): PoseMessage {
  return {
    type: 'pose', t: 0, sentAt: 0, poseMs: 0, cameraMs: 0, bridgeMs: 0, punchMode,
    joints: { [LM.leftWrist]: { x, y: 0 } },
    punched: { left: punched, right: false },
    speed: { left: speed, right: 0 },
  };
}

test('orbs land on the beat and stay above the hips', () => {
  assert.equal(makeOrb(3, 1000, 1.3).beatAt, 1000 + 3 * BEATS_PER_ORB * BEAT_MS);
  for (let i = 0; i < 10; i++) {
    assert.ok(makeOrb(i, 0, 0.5, () => i / 10).y + HIT_RADIUS <= 0.5 + 1e-9);
  }
});

test('judge grades by timing', () => {
  assert.equal(judge(orb, pose(), 10050), 'perfect');
  assert.equal(judge(orb, pose(), 9750), 'good');
  assert.equal(judge(orb, pose(), 10400), null);
});

test('judge needs the wrist in the orb, and a punch in punch mode', () => {
  assert.equal(judge(orb, pose(true, true, 2), 10000), null);
  assert.equal(judge(orb, pose(false, true), 10000), null);
  assert.equal(judge(orb, pose(false, false), 10000), 'perfect');
});

test('every fourth target is a box, worth double', () => {
  assert.deepEqual([0, 1, 2, 3].map((id) => makeOrb(id, 0, 1.3).kind), ['balloon', 'balloon', 'balloon', 'box']);
  assert.equal(addResult(newScore(), 'perfect', 'box').points, 200);
});

test('handsOn names the hand that hit', () => {
  assert.deepEqual(handsOn(orb, pose()), ['left']);
  assert.deepEqual(handsOn(orb, pose(false)), []);
});

test('a slow punch does not score', () => {
  const slow = pose(true, true, 1, 2);
  assert.equal(judge(orb, slow, 10000), null);
  assert.equal(isTooSlow(orb, slow, 10000), true);
  assert.equal(isTooSlow(orb, pose(), 10000), false);
  // Touch mode has no punches to time.
  assert.equal(judge(orb, pose(false, false, 1, 0), 10000), 'perfect');
});

test('misses wait for the hit window and the network', () => {
  assert.equal(isMissed(orb, 10600), false);
  assert.equal(isMissed(orb, 10700), true);
});

test('combos multiply points and a miss resets them', () => {
  let score = newScore();
  for (let i = 0; i < 10; i++) score = addResult(score, 'perfect');
  assert.equal(score.points, 900 + 200);
  score = addResult(score, 'miss');
  assert.deepEqual([score.combo, score.bestCombo, score.hits, score.misses], [0, 10, 10, 1]);
});

test('clockOffset assumes the reply took as long as the ping', () => {
  assert.equal(clockOffset(1000, 6020, 1040), 5000);
});
