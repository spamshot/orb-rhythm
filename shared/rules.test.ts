import assert from 'node:assert/strict';
import { test } from 'node:test';

import { LM } from '../src/game.ts';
import type { PoseMessage } from './protocol.ts';
import {
  addResult, BEAT_MS, BEATS_PER_ORB, clockOffset, HIT_RADIUS, isMissed, judge, makeOrb, newScore, type Orb,
} from './rules.ts';

const orb: Orb = { id: 0, beatAt: 10000, x: 1, y: 0 };

function pose(punched = true, punchMode = true, x = 1): PoseMessage {
  return {
    type: 'pose', t: 0, sentAt: 0, poseMs: 0, cameraMs: 0, bridgeMs: 0, punchMode,
    joints: { [LM.leftWrist]: { x, y: 0 } },
    punched: { left: punched, right: false },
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
