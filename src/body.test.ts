import assert from 'node:assert/strict';
import { test } from 'node:test';

import { toBody } from './body.ts';

const size = { width: 1000, height: 1000 };

function pose(points: Record<number, [number, number]>): number[] {
  const landmarks = new Array(33 * 3).fill(0);
  for (const [index, [x, y]] of Object.entries(points)) landmarks.splice(Number(index) * 3, 3, x, y, 1);
  return landmarks;
}

const player = pose({ 11: [0.4, 0.4], 12: [0.6, 0.4], 15: [0.2, 0.2] });

test('joints are measured in shoulder widths from mid-shoulders', () => {
  const { joints } = toBody(player, size, null, false);
  assert.deepEqual(joints[15], { x: -1.5, y: -1 });
  assert.equal(joints[16], undefined);
});

test('flip mirrors left and right', () => {
  assert.deepEqual(toBody(player, size, null, true).joints[15], { x: 1.5, y: -1 });
});

test('the anchor follows gradually and survives a lost frame', () => {
  const first = toBody(player, size, null, false).anchor;
  const moved = pose({ 11: [0.5, 0.4], 12: [0.7, 0.4] });
  assert.ok(Math.abs(toBody(moved, size, first, false).anchor!.mid.x - 520) < 1e-9);
  assert.deepEqual(toBody([], size, first, false), { joints: {}, anchor: first });
});

test('turning into a stance does not change the scale', () => {
  const size = { width: 1000, height: 2000 };
  const landmarks = new Array(33 * 3).fill(0);
  const depths = new Array(33).fill(0);
  // Square on, the shoulders look 200 px apart. Turned, they look 120 px apart and 160 px deep.
  landmarks.splice(11 * 3, 3, 0.44, 0.4, 1);
  landmarks.splice(12 * 3, 3, 0.56, 0.4, 1);
  depths[11] = -0.08;
  depths[12] = 0.08;
  const { anchor } = toBody(landmarks, size, null, false, depths);
  assert.ok(Math.abs(anchor!.unit - 200) < 1e-9);
});

