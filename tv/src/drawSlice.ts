/** Draws Syrup Slice: the food, the butter knives in the player's hands and what a cut leaves behind. */

import type { Point } from '../../src/game.ts';
import type { Joints } from '../../shared/protocol.ts';
import { HANDS } from '../../shared/rules.ts';
import { ITEM_RADIUS, position, type Blade, type Food, type Item } from '../../shared/slice.ts';
import { glow, prepare } from './draw.ts';

export type Cut = Point & { food: Food; at: number; angle: number; id: number };
export type Popup = Point & { text: string; color: string; at: number };
export type Blades = { left: Blade; right: Blade };

const HALF_MS = 900;
const POPUP_MS = 700;
const TRAIL_MS = 220;
const TRAIL = { left: '#fca5a5', right: '#93c5fd' };

type Context = CanvasRenderingContext2D;

/** `clock` is the phone's clock, which the blade positions are stamped with. */
export function drawSlice(
  canvas: HTMLCanvasElement, joints: Joints, blades: Blades, items: Item[], cuts: Cut[], popups: Popup[],
  now: number, clock: number,
) {
  const { context, unit, screen } = prepare(canvas);
  const radius = ITEM_RADIUS * unit;

  // Syrup left behind by earlier cuts.
  for (const cut of cuts) if (cut.food !== 'burnt') splat(context, screen(cut), radius, (now - cut.at) / HALF_MS, cut.id);

  for (const item of items) {
    if (now < item.tossedAt) continue;
    const { x, y } = screen(position(item, now));
    context.save();
    context.translate(x, y);
    if (item.food === 'burnt') glow(context, 0, 0, radius * 1.7, 'rgba(239, 68, 68, 0.75)');
    context.rotate(((now - item.tossedAt) / 1000) * (item.id % 2 ? 1.6 : -1.6));
    food(context, item.food, radius);
    context.restore();
    if (item.food === 'burnt') smoke(context, x, y, radius, now);
  }

  for (const cut of cuts) halves(context, screen(cut), cut, radius, unit, (now - cut.at) / HALF_MS);

  for (const { side, wrist } of HANDS) {
    trail(context, blades[side].filter((p) => clock - p.t < TRAIL_MS).map(screen), TRAIL[side], unit);
    const hand = joints[wrist];
    if (hand) knife(context, screen(hand), blades[side], TRAIL[side], unit);
  }

  context.textAlign = 'center';
  context.font = `800 ${unit * 0.3}px system-ui`;
  for (const popup of popups) {
    const age = (now - popup.at) / POPUP_MS;
    if (age > 1) continue;
    const { x, y } = screen(popup);
    context.globalAlpha = 1 - age;
    context.fillStyle = popup.color;
    context.fillText(popup.text, x, y - age * unit * 0.5);
    context.globalAlpha = 1;
  }
}

/** A pancake or a waffle centred on the origin. */
function food(context: Context, kind: Food, r: number) {
  const burnt = kind === 'burnt';
  context.lineJoin = 'round';
  if (kind === 'waffle') {
    context.fillStyle = '#b45309';
    context.beginPath();
    context.roundRect(-r, -r, r * 2, r * 2, r * 0.45);
    context.fill();
    context.fillStyle = '#f59e0b';
    context.beginPath();
    context.roundRect(-r * 0.86, -r * 0.86, r * 1.72, r * 1.72, r * 0.34);
    context.fill();
    // Sixteen pockets, each shaded on its upper edge.
    const step = r * 0.39;
    for (let row = 0; row < 4; row++) {
      for (let column = 0; column < 4; column++) {
        const x = -r * 0.75 + column * step;
        const y = -r * 0.75 + row * step;
        context.fillStyle = '#92400e';
        context.fillRect(x, y, step * 0.74, step * 0.74);
        context.fillStyle = '#d97706';
        context.fillRect(x + step * 0.1, y + step * 0.18, step * 0.54, step * 0.46);
      }
    }
  } else {
    context.fillStyle = burnt ? '#0c0a09' : '#b45309';
    context.beginPath();
    context.arc(0, 0, r, 0, Math.PI * 2);
    context.fill();
    const top = context.createRadialGradient(-r * 0.3, -r * 0.3, 0, 0, 0, r);
    top.addColorStop(0, burnt ? '#57534e' : '#fde68a');
    top.addColorStop(0.7, burnt ? '#292524' : '#f59e0b');
    top.addColorStop(1, burnt ? '#1c1917' : '#d97706');
    context.fillStyle = top;
    context.beginPath();
    context.arc(0, 0, r * 0.88, 0, Math.PI * 2);
    context.fill();
  }
  if (burnt) {
    // Cracks, so it reads as ruined even where the red glow is hard to see.
    context.strokeStyle = '#f97316';
    context.lineWidth = r * 0.07;
    context.beginPath();
    context.moveTo(-r * 0.6, -r * 0.2);
    context.lineTo(-r * 0.15, r * 0.05);
    context.lineTo(-r * 0.3, r * 0.45);
    context.moveTo(-r * 0.15, r * 0.05);
    context.lineTo(r * 0.3, -r * 0.1);
    context.lineTo(r * 0.55, -r * 0.45);
    context.moveTo(r * 0.3, -r * 0.1);
    context.lineTo(r * 0.5, r * 0.4);
    context.stroke();
    return;
  }
  // Syrup and a pat of butter.
  context.strokeStyle = 'rgba(120, 45, 10, 0.75)';
  context.lineWidth = r * 0.16;
  context.lineCap = 'round';
  context.beginPath();
  context.moveTo(-r * 0.55, r * 0.15);
  context.bezierCurveTo(-r * 0.25, -r * 0.5, r * 0.1, r * 0.55, r * 0.55, -r * 0.1);
  context.stroke();
  context.fillStyle = '#fef08a';
  context.beginPath();
  context.roundRect(-r * 0.22, -r * 0.24, r * 0.44, r * 0.36, r * 0.08);
  context.fill();
}

function smoke(context: Context, x: number, y: number, r: number, now: number) {
  context.strokeStyle = 'rgba(214, 211, 209, 0.6)';
  context.lineWidth = r * 0.1;
  context.lineCap = 'round';
  for (const side of [-0.45, 0.1, 0.55]) {
    const sway = Math.sin(now / 180 + side * 9) * r * 0.25;
    context.beginPath();
    context.moveTo(x + side * r, y - r * 0.9);
    context.quadraticCurveTo(x + side * r + sway, y - r * 1.35, x + side * r - sway * 0.5, y - r * 1.8);
    context.stroke();
  }
}

/** The two halves fly apart, each side of the line the knife took, and fall. */
function halves(context: Context, at: Point, cut: Cut, r: number, unit: number, age: number) {
  if (age > 1) return;
  context.globalAlpha = Math.min(1, (1 - age) * 2);
  for (const side of [-1, 1]) {
    const apart = unit * 0.7 * age * side;
    context.save();
    context.translate(
      at.x - Math.sin(cut.angle) * apart,
      at.y + Math.cos(cut.angle) * apart + unit * age * age * 2,
    );
    context.rotate(cut.angle + side * age * 2.5);
    context.beginPath();
    context.rect(-r * 1.5, side < 0 ? -r * 1.5 : 0, r * 3, r * 1.5);
    context.clip();
    context.rotate(-cut.angle);
    food(context, cut.food, r);
    context.restore();
  }
  context.globalAlpha = 1;
}

/** Drops of syrup where something was cut. */
function splat(context: Context, at: Point, r: number, age: number, seed: number) {
  if (age > 1) return;
  context.globalAlpha = (1 - age) * 0.8;
  context.fillStyle = '#92400e';
  const spread = 1 - (1 - Math.min(1, age * 3)) ** 2;
  for (let i = 0; i < 11; i++) {
    const angle = (i / 11) * Math.PI * 2 + seed;
    const reach = r * (0.5 + ((i * 7 + seed) % 5) * 0.28) * spread;
    context.beginPath();
    context.arc(at.x + Math.cos(angle) * reach, at.y + Math.sin(angle) * reach + r * age * age, r * (0.07 + (i % 3) * 0.05), 0, Math.PI * 2);
    context.fill();
  }
  context.globalAlpha = 1;
}

function trail(context: Context, points: Point[], color: string, unit: number) {
  context.strokeStyle = color;
  context.lineCap = 'round';
  for (let i = 1; i < points.length; i++) {
    // Thin and faint at the old end.
    const fresh = i / (points.length - 1);
    context.globalAlpha = fresh * 0.85;
    context.lineWidth = unit * (0.03 + fresh * 0.14);
    context.beginPath();
    context.moveTo(points[i - 1].x, points[i - 1].y);
    context.lineTo(points[i].x, points[i].y);
    context.stroke();
  }
  context.globalAlpha = 1;
}

/** A butter knife that leans the way the hand is moving, with a ring in the hand's color. */
function knife(context: Context, at: Point, blade: Blade, color: string, unit: number) {
  const last = blade.at(-1);
  const first = blade[0];
  const lean = last && first ? Math.max(-1.2, Math.min(1.2, (last.x - first.x) * 2)) : 0;
  context.save();
  context.translate(at.x, at.y);
  context.rotate(lean);
  context.fillStyle = '#e2e8f0';
  context.strokeStyle = '#475569';
  context.lineWidth = unit * 0.025;
  context.beginPath();
  context.roundRect(-unit * 0.08, -unit * 0.72, unit * 0.16, unit * 0.62, [unit * 0.08, unit * 0.08, 0, 0]);
  context.fill();
  context.stroke();
  context.fillStyle = color;
  context.beginPath();
  context.roundRect(-unit * 0.075, -unit * 0.12, unit * 0.15, unit * 0.34, unit * 0.06);
  context.fill();
  context.stroke();
  context.restore();
}
