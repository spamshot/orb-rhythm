import assert from 'node:assert/strict';
import { test } from 'node:test';

import { newScore } from './rules.ts';
import {
  addDrop, addSlice, BURNT_PENALTY, crosses, follow, FLOOR_Y, isDropped, POINTS, position, swipe, toss, wave,
  type Blade,
} from './slice.ts';

const half = () => 0.5;

/** A hand moving sideways at a steady speed, seen every 33 ms. */
function moving(speed: number): Blade {
  let blade: Blade = [];
  for (let t = 0; t <= 200; t += 33) blade = follow(blade, { x: (speed * t) / 1000, y: 0 }, t);
  return blade;
}

test('a tossed item rises into reach and falls off the screen', () => {
  for (const random of [() => 0, half, () => 0.999]) {
    const item = toss(1, 1000, random);
    const peak = position(item, 1000 + (-item.vy / item.gravity) * 1000);
    assert.ok(peak.y >= -1.11 && peak.y <= 0.01, `peak ${peak.y}`);
    assert.ok(Math.abs(peak.x) <= 1.41);
    assert.equal(position(item, 1000).y, FLOOR_Y);
    assert.equal(isDropped(item, 1000), false);
    assert.equal(isDropped(item, 5000), true);
  }
});

test('only a quick hand cuts', () => {
  assert.equal(swipe(moving(1)), null);
  assert.ok(swipe(moving(5)));
  assert.equal(swipe(moving(100)), null);
  assert.equal(swipe([]), null);
});

test('a hand that was lost does not join up with where it comes back', () => {
  const blade = follow(follow([], { x: -2, y: 0 }, 0), { x: 2, y: 0 }, 1000);
  assert.equal(swipe(blade), null);
});

test('a stroke cuts what it passes through', () => {
  assert.equal(crosses({ x: -1, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 0.3 }), true);
  assert.equal(crosses({ x: -1, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }), false);
  assert.equal(crosses({ x: -2, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 0 }), false);
});

test('food scores, a burnt one costs, a dropped one ends the combo', () => {
  const sliced = addSlice(addSlice(newScore(), 'pancake'), 'waffle');
  assert.equal(sliced.points, POINTS * 2);
  assert.equal(sliced.combo, 2);
  const burnt = addSlice({ ...sliced, points: 80 }, 'burnt');
  assert.equal(burnt.points, 80 - BURNT_PENALTY);
  assert.equal(burnt.combo, 0);
  assert.equal(addSlice(sliced, 'burnt').points, 0);
  assert.equal(addDrop(sliced, 'waffle').combo, 0);
  assert.equal(addDrop(sliced, 'burnt'), sliced);
});

test('no burnt ones at the start', () => {
  assert.equal(wave(0, () => 0).burnt, false);
  assert.equal(wave(20_000, () => 0).burnt, true);
  assert.ok(wave(60_000).wait < wave(0).wait);
});
