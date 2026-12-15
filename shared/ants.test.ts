import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MAX_HEIGHT } from '../src/punch.ts';
import {
  addLeak, addSquash, addWave, advance, ANTS, BREAK_MS, LIVES, newField, PATH, PATH_LENGTH, pointAt, punchAt,
  walked, waveAnts, type Ant, type Field,
} from './ants.ts';
import { newScore } from './rules.ts';

const ant = (kind: Ant['kind'], bornAt = 0): Ant =>
  ({ id: 0, kind, bornAt, speed: ANTS[kind].speed, needs: ANTS[kind].needs, hitBy: -1 });
const fieldWith = (...ants: Ant[]): Field => ({ ...newField(0), wave: 1, nextWaveAt: null, ants });

test('the path runs from the nest to the picnic', () => {
  assert.deepEqual({ x: pointAt(0).x, y: pointAt(0).y }, PATH[0]);
  const end = pointAt(PATH_LENGTH);
  assert.deepEqual({ x: end.x, y: end.y }, PATH.at(-1));
});

test('no part of the path is too low to punch', () => {
  for (const point of PATH) assert.ok(point.y < MAX_HEIGHT);
});

test('the first wave comes after a quiet moment', () => {
  const quiet = advance(newField(0), BREAK_MS - 1).field;
  assert.equal(quiet.wave, 0);
  const started = advance(quiet, BREAK_MS).field;
  assert.equal(started.wave, 1);
  assert.equal(started.ants.length, 1);
  assert.equal(started.waiting.length, waveAnts(1, 0).length - 1);
});

test('later waves are bigger, faster and bring new ants', () => {
  const kinds = (wave: number) => new Set(waveAnts(wave, 0).map((a) => a.kind));
  assert.ok(waveAnts(4, 0).length > waveAnts(1, 0).length);
  assert.ok(waveAnts(4, 0)[0].speed > waveAnts(1, 0)[0].speed);
  assert.deepEqual(kinds(1), new Set(['worker', 'red', 'blue']));
  assert.deepEqual(kinds(2), new Set(['worker', 'red', 'blue', 'soldier']));
  assert.deepEqual(kinds(3), new Set(['worker', 'red', 'blue', 'soldier', 'runner']));
});

test('a punch on an ant squashes it', () => {
  const field = fieldWith(ant('worker'));
  const now = 4000;
  const at = pointAt(walked(field.ants[0], now));
  const landed = punchAt(field, { x: at.x + 0.2, y: at.y }, 'left', 1, now);
  assert.equal(landed.struck.length, 1);
  assert.equal(landed.field.ants.length, 0);
  assert.equal(punchAt(field, { x: at.x, y: at.y + 1 }, 'left', 1, now).struck.length, 0);
});

test('a colored ant only falls to its own glove', () => {
  for (const [kind, right, wrong] of [['red', 'left', 'right'], ['blue', 'right', 'left']] as const) {
    const field = fieldWith(ant(kind));
    const at = pointAt(walked(field.ants[0], 4000));
    const missed = punchAt(field, at, wrong, 1, 4000);
    assert.equal(missed.struck[0].wrong, true);
    assert.equal(missed.field.ants.length, 1);
    assert.equal(punchAt(missed.field, at, right, 2, 4000).field.ants.length, 0);
  }
});

test('a soldier needs one punch from each glove', () => {
  const field = fieldWith(ant('soldier'));
  const at = pointAt(walked(field.ants[0], 4000));
  const first = punchAt(field, at, 'right', 1, 4000).field;
  assert.deepEqual(first.ants[0].needs, ['left']);
  assert.equal(punchAt(first, at, 'right', 1, 4000).struck.length, 0);
  assert.equal(punchAt(first, at, 'right', 2, 4000).field.ants.length, 1);
  assert.equal(punchAt(first, at, 'left', 3, 4000).field.ants.length, 0);
});

test('an ant that reaches the picnic costs a life', () => {
  const field = fieldWith(ant('worker'), ant('worker', 10_000));
  const after = advance(field, (PATH_LENGTH / ANTS.worker.speed) * 1000 + 1);
  assert.equal(after.leaked, 1);
  assert.equal(after.field.lives, LIVES - 1);
  assert.equal(after.field.ants.length, 1);
});

test('clearing a wave starts the break before the next one', () => {
  const after = advance(fieldWith(), 5000);
  assert.equal(after.cleared, 1);
  assert.equal(after.field.nextWaveAt, 5000 + BREAK_MS);
  assert.equal(advance(after.field, 5001).cleared, null);
});

test('nothing moves on once the picnic is gone', () => {
  const lost = { ...fieldWith(), lives: 0 };
  assert.deepEqual(advance(lost, 99_999), { field: lost, leaked: 0, cleared: null });
});

test('squashes build a combo and a leak ends it', () => {
  let score = newScore();
  for (let i = 0; i < 10; i++) score = addSquash(score, 'worker');
  // The tenth is worth double.
  assert.equal(score.points, 110);
  assert.equal(addLeak(score, 2).combo, 0);
  assert.equal(addLeak(score, 2).misses, 2);
  assert.equal(addWave(score, 3).points, 260);
});
