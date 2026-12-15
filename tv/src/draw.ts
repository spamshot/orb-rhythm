/** Draws the player's gloves and the targets. Body units are shoulder widths from mid-shoulders. */

import type { Point } from '../../src/game.ts';
import type { Joints } from '../../shared/protocol.ts';
import { HANDS, HIT_RADIUS, LEAD_MS, type Orb } from '../../shared/rules.ts';

export type Flash = Point & { text: string; at: number; orb: Orb };
export type Forward = { left: number; right: number };

const FLASH_MS = 600;
const BREAK_MS = 900;
/** Light, main and dark shade of each balloon. */
const BALLOONS = [
  ['#ffe4f3', '#ec4899', '#9d174d'],
  ['#fef9c3', '#f59e0b', '#92400e'],
  ['#dcfce7', '#22c55e', '#166534'],
  ['#f3e8ff', '#a855f7', '#6b21a8'],
] as const;
const MAX_WIDTH = 960;

/** Sizes and clears the canvas, and maps body units onto it. Shared by both games. */
export function prepare(canvas: HTMLCanvasElement) {
  // Drawn small and stretched by the browser: a Raspberry Pi cannot repaint a large screen quickly.
  const scale = Math.min(1, MAX_WIDTH / canvas.clientWidth);
  const width = Math.round(canvas.clientWidth * scale);
  const height = Math.round(canvas.clientHeight * scale);
  const context = canvas.getContext('2d')!;
  // Setting the size reallocates the canvas, so only do it when the screen changes.
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  context.clearRect(0, 0, width, height);
  const unit = unitSize(width, height);
  const screen = (p: Point) => ({ x: width / 2 + p.x * unit, y: height * CHEST + p.y * unit });
  return { context, unit, screen };
}

/** How many pixels one shoulder width takes up. */
export const unitSize = (width: number, height: number) => Math.min(width / 6, height / 5);
/** How far down the screen the middle of the shoulders is drawn. */
export const CHEST = 0.45;

export function draw(canvas: HTMLCanvasElement, joints: Joints, forward: Forward, orbs: Orb[], flashes: Flash[], now: number) {
  const { context, unit, screen } = prepare(canvas);

  for (const orb of orbs) {
    const progress = 1 - (orb.beatAt - now) / LEAD_MS;
    if (progress < 0) continue;
    const { x, y } = screen(orb);
    const size = HIT_RADIUS * unit * Math.min(1, 0.3 + progress * 0.7);
    context.globalAlpha = Math.min(1, 0.35 + progress * 0.65);
    if (orb.kind === 'box') drawBox(context, x, y, size);
    else drawBalloon(context, x, y, size, BALLOONS[orb.id % BALLOONS.length], Math.sin(now / 300 + orb.id));
    // The ring closes onto the target exactly on the beat.
    context.globalAlpha = 1;
    context.strokeStyle = '#fff';
    context.lineWidth = Math.max(2, unit * 0.02);
    context.beginPath();
    context.arc(x, y, HIT_RADIUS * unit * (1 + Math.max(0, 1 - progress) * 1.5), 0, Math.PI * 2);
    context.stroke();
  }

  for (const flash of flashes) {
    // Only a hit breaks the target.
    if (flash.text !== 'Perfect' && flash.text !== 'Good') continue;
    const age = (now - flash.at) / BREAK_MS;
    if (age > 1) continue;
    if (flash.orb.kind === 'box') breakBox(context, screen(flash), age, unit);
    else popBalloon(context, screen(flash), age, unit, BALLOONS[flash.orb.id % BALLOONS.length]);
  }

  // Gloves last, so the player can always see where their hands are.
  drawGloves(context, joints, forward, screen, unit);

  context.textAlign = 'center';
  context.font = `800 ${unit * 0.3}px system-ui`;
  for (const flash of flashes) {
    const age = (now - flash.at) / FLASH_MS;
    if (age > 1) continue;
    const { x, y } = screen(flash);
    context.globalAlpha = 1 - age;
    context.fillStyle = flash.text === 'Miss' ? '#94a3b8' : flash.text === 'Too slow' ? '#fb923c' : '#fde047';
    context.fillText(flash.text, x, y - age * unit * 0.4);
    context.globalAlpha = 1;
  }
}

type ToScreen = (p: Point) => Point;

const LEATHER = {
  left: { light: '#fecaca', main: '#ef4444', dark: '#7f1d1d', glow: 'rgba(239, 68, 68, 0.55)', thumb: 1 },
  right: { light: '#bfdbfe', main: '#3b82f6', dark: '#1e3a8a', glow: 'rgba(59, 130, 246, 0.55)', thumb: -1 },
} as const;
type Leather = (typeof LEATHER)['left' | 'right'];

/** A side-on glove stands upright, leaning a little toward the middle. */
const LEAN = 0.3;

/**
 * Red for one hand and blue for the other, each on its wrist. A glove is seen from the side until a
 * punch is detected; then it faces the screen and grows. It never turns with the arm: the camera
 * cannot tell which way a forearm points well enough for that.
 */
export function drawGloves(
  context: CanvasRenderingContext2D, joints: Joints, forward: Forward, screen: ToScreen, unit: number,
) {
  // The nearer fist is drawn last, on top.
  for (const hand of [...HANDS].sort((a, b) => forward[a.side] - forward[b.side])) {
    const wrist = joints[hand.wrist];
    if (!wrist) continue;
    const { x, y } = screen(wrist);
    const near = forward[hand.side];
    const r = unit * 0.24 * (1 + near * 0.4);
    const colors = LEATHER[hand.side];

    context.save();
    context.translate(x, y);
    glow(context, 0, 0, r * 1.8, colors.glow);
    context.lineWidth = Math.max(2, r * 0.12);
    context.strokeStyle = colors.dark;
    context.lineCap = 'round';
    if (near > 0.5) {
      gloveFront(context, r, colors);
    } else {
      context.rotate(-Math.PI / 2 + LEAN * colors.thumb);
      gloveSide(context, r, colors);
    }
    context.restore();
  }
}

function leatherFill(context: CanvasRenderingContext2D, r: number, { light, main, dark }: Leather) {
  const fill = context.createRadialGradient(-r * 0.25, -r * 0.4, 0, 0, 0, r * 1.3);
  fill.addColorStop(0, light);
  fill.addColorStop(0.35, main);
  fill.addColorStop(1, dark);
  return fill;
}

/** Knuckles first, the thumb wrapped across the front and the wrist hidden behind. */
function gloveFront(context: CanvasRenderingContext2D, r: number, colors: Leather) {
  const { thumb } = colors;
  context.fillStyle = '#f8fafc';
  context.beginPath();
  context.roundRect(-r * 0.6, r * 0.6, r * 1.2, r * 0.6, r * 0.2);
  context.fill();
  context.stroke();
  context.fillStyle = leatherFill(context, r, colors);
  context.beginPath();
  context.roundRect(-r, -r * 1.05, r * 2, r * 2, [r * 0.9, r * 0.9, r * 0.7, r * 0.7]);
  context.fill();
  context.stroke();
  // Thumb
  context.beginPath();
  context.ellipse(thumb * r * 0.2, r * 0.45, r * 0.75, r * 0.34, thumb * -0.3, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  // Seam under the knuckles
  context.beginPath();
  context.arc(0, r * 0.35, r * 0.95, Math.PI * 1.27, Math.PI * 1.73);
  context.stroke();
}

function gloveSide(context: CanvasRenderingContext2D, r: number, colors: Leather) {
  const { thumb } = colors;
  context.fillStyle = '#f8fafc';
  context.beginPath();
  context.roundRect(-r * 1.6, -r * 0.6, r * 0.75, r * 1.2, r * 0.2);
  context.fill();
  context.stroke();
  context.fillStyle = leatherFill(context, r, colors);
  context.beginPath();
  context.roundRect(-r, -r * 0.85, r * 2, r * 1.7, [r * 0.45, r * 0.85, r * 0.85, r * 0.45]);
  context.fill();
  context.stroke();
  context.beginPath();
  context.ellipse(-r * 0.05, thumb * r * 0.6, r * 0.65, r * 0.34, thumb * 0.25, 0, Math.PI * 2);
  context.fill();
  context.stroke();
}

function drawBalloon(
  context: CanvasRenderingContext2D, x: number, y: number, size: number,
  [light, main, dark]: (typeof BALLOONS)[number], sway: number,
) {
  glow(context, x, y, size * 1.6, `${main}99`);
  context.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  context.lineWidth = Math.max(1, size * 0.04);
  context.beginPath();
  context.moveTo(x, y + size * 1.1);
  context.quadraticCurveTo(x + sway * size * 0.4, y + size * 1.6, x, y + size * 2.1);
  context.stroke();
  const rubber = context.createRadialGradient(x - size * 0.35, y - size * 0.45, 0, x, y, size * 1.2);
  rubber.addColorStop(0, light);
  rubber.addColorStop(0.4, main);
  rubber.addColorStop(1, dark);
  context.fillStyle = rubber;
  context.beginPath();
  context.ellipse(x, y, size * 0.92, size * 1.08, 0, 0, Math.PI * 2);
  context.fill();
  // Knot
  context.beginPath();
  context.moveTo(x, y + size);
  context.lineTo(x - size * 0.14, y + size * 1.24);
  context.lineTo(x + size * 0.14, y + size * 1.24);
  context.fill();
}

function drawBox(context: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const half = size * 0.9;
  glow(context, x, y, size * 1.8, 'rgba(251, 191, 36, 0.6)');
  context.fillStyle = '#b45309';
  context.fillRect(x - half, y - half, half * 2, half * 2);
  context.strokeStyle = '#fcd34d';
  context.lineWidth = size * 0.16;
  context.strokeRect(x - half, y - half, half * 2, half * 2);
  context.beginPath();
  context.moveTo(x - half, y - half);
  context.lineTo(x + half, y + half);
  context.moveTo(x + half, y - half);
  context.lineTo(x - half, y + half);
  context.stroke();
}

/** Scraps of rubber thrown outwards and falling. `age` runs from 0 to 1. */
function popBalloon(
  context: CanvasRenderingContext2D, at: Point, age: number, unit: number,
  [light, main]: (typeof BALLOONS)[number],
) {
  if (age < 0.25) glow(context, at.x, at.y, unit * (0.4 + age * 2), light);
  context.globalAlpha = 1 - age;
  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2 + (i % 3) * 0.2;
    const reach = unit * (0.6 + (i % 4) * 0.22) * (1 - (1 - age) ** 3);
    context.save();
    context.translate(at.x + Math.cos(angle) * reach, at.y + Math.sin(angle) * reach + unit * age * age * 0.9);
    context.rotate(angle + age * (i % 2 ? 9 : -9));
    context.fillStyle = i % 5 === 0 ? light : main;
    context.beginPath();
    context.moveTo(-unit * 0.09, 0);
    context.quadraticCurveTo(0, -unit * 0.08, unit * 0.09, 0);
    context.quadraticCurveTo(0, unit * 0.02, -unit * 0.09, 0);
    context.fill();
    context.restore();
  }
  context.globalAlpha = 1;
}

/** Planks and splinters that fly apart, spin and drop. */
function breakBox(context: CanvasRenderingContext2D, at: Point, age: number, unit: number) {
  context.globalAlpha = Math.min(1, (1 - age) * 1.6);
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2 + 0.3;
    const reach = unit * (0.7 + (i % 3) * 0.3) * age;
    context.save();
    context.translate(
      at.x + Math.cos(angle) * reach,
      at.y + Math.sin(angle) * reach - unit * age * 0.8 + unit * age * age * 2.2,
    );
    context.rotate(angle + age * (i % 2 ? 7 : -7));
    const long = unit * (i % 2 ? 0.34 : 0.2);
    context.fillStyle = i % 3 === 0 ? '#fcd34d' : '#b45309';
    context.fillRect(-long / 2, -unit * 0.05, long, unit * 0.1);
    context.restore();
  }
  context.globalAlpha = 1;
}

export function glow(context: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string) {
  const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  context.fillStyle = gradient;
  context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}
