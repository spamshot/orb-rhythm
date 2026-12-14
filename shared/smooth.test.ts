import assert from 'node:assert/strict';
import { test } from 'node:test';

import { smoother } from './smooth.ts';

test('shake at rest is mostly removed', () => {
  const steady = smoother();
  const xs: number[] = [];
  for (let i = 0; i < 90; i++) xs.push(steady({ 15: { x: i % 2 ? 0.04 : -0.04, y: 0 } }, i * 33)[15].x);
  const settled = xs.slice(30);
  assert.ok(Math.max(...settled) - Math.min(...settled) < 0.015);
});

test('a fast punch is followed closely', () => {
  const steady = smoother();
  for (let i = 0; i < 30; i++) steady({ 15: { x: 0, y: 0 } }, i * 33);
  let x = 0;
  // One shoulder width in a fifth of a second.
  for (let i = 1; i <= 6; i++) x = steady({ 15: { x: i / 6, y: 0 } }, (29 + i) * 33)[15].x;
  assert.ok(x > 0.7, String(x));
});

test('a briefly lost joint is held, then dropped', () => {
  const steady = smoother();
  steady({ 15: { x: 1, y: 0 } }, 0);
  assert.deepEqual(steady({}, 100)[15], { x: 1, y: 0 });
  assert.equal(steady({}, 400)[15], undefined);
});
