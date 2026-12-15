/** Draws Picnic Defense: the path, the nest, the picnic, the ants and what a punch leaves behind. */

import type { Point } from '../../src/game.ts';
import type { Joints } from '../../shared/protocol.ts';
import {
  LIVES, PATH, PUNCH_RADIUS, pointAt, walked, type AntKind, type Field, type Need,
} from '../../shared/ants.ts';
import { drawGloves, glow, prepare, type Forward } from './draw.ts';

/** `need` is the glove the ant still wants, and `wrong` that this punch was the other one. */
export type Squash = Point & { at: number; kind: AntKind; dead: boolean; need?: Need; wrong: boolean };
/** A word across the middle of the screen, such as the wave number. */
export type Banner = { text: string; at: number };

const SQUASH_MS = 800;
const BANNER_MS = 1800;
/** How big each kind is drawn, against a worker. */
const SIZE: Record<AntKind, number> = { worker: 1, red: 1.15, blue: 1.15, runner: 0.8, soldier: 1.5 };
/** Body and rim. Red and blue match the gloves, so no other ant may use them. */
const COLORS = {
  plain: ['#292524', '#a8a29e'],
  runner: ['#15803d', '#bbf7d0'],
  left: ['#dc2626', '#fecaca'],
  right: ['#2563eb', '#bfdbfe'],
} as const;
type Color = keyof typeof COLORS;

/** The colors of the abdomen, and of the head and middle. A soldier shows both gloves it needs. */
function colorsOf(kind: AntKind, needs: Need[]): [Color, Color] {
  if (kind === 'runner') return ['runner', 'runner'];
  const [first = 'any', second = first] = needs;
  return [first === 'any' ? 'plain' : first, second === 'any' ? 'plain' : second];
}

type Context = CanvasRenderingContext2D;

// Flat colors only for the ants: gradients on every one would slow a Raspberry Pi.
export function drawAnts(
  canvas: HTMLCanvasElement, joints: Joints, forward: Forward, field: Field, squashes: Squash[], banner: Banner | null,
  now: number,
) {
  const { context, unit, screen } = prepare(canvas);

  path(context, PATH.map(screen), unit);
  nest(context, screen(PATH[0]), unit);
  picnic(context, screen(PATH[PATH.length - 1]), unit, field.lives);

  for (const squash of squashes) {
    const age = (now - squash.at) / SQUASH_MS;
    if (squash.dead && age <= 1) splat(context, screen(squash), unit * 0.22 * SIZE[squash.kind], age);
  }

  for (const ant of field.ants) {
    const at = pointAt(walked(ant, now));
    const { x, y } = screen(at);
    context.save();
    context.translate(x, y);
    context.rotate(at.angle);
    drawAnt(context, colorsOf(ant.kind, ant.needs), unit * 0.17 * SIZE[ant.kind], now / 70 + ant.id);
    context.restore();
  }

  drawGloves(context, joints, forward, screen, unit);

  // Where a punch landed, over the gloves so it is seen.
  for (const squash of squashes) {
    const age = (now - squash.at) / SQUASH_MS;
    if (age > 1) continue;
    const { x, y } = screen(squash);
    if (age < 0.3 && !squash.wrong) burst(context, x, y, unit * PUNCH_RADIUS * (0.6 + age * 2), 1 - age / 0.3);
    context.globalAlpha = 1 - age;
    context.textAlign = 'center';
    context.font = `800 ${unit * 0.28}px system-ui`;
    const glove = squash.need === 'left' ? 'red' : 'blue';
    context.fillStyle = squash.dead ? '#fde047' : COLORS[squash.need === 'left' ? 'left' : 'right'][1];
    const word = squash.dead ? 'Squash!' : squash.wrong ? `Use ${glove}!` : `Now ${glove}!`;
    context.fillText(word, x, y - unit * (0.25 + age * 0.4));
    context.globalAlpha = 1;
  }

  if (banner) {
    const age = (now - banner.at) / BANNER_MS;
    if (age >= 0 && age <= 1) {
      context.globalAlpha = Math.min(1, (1 - age) * 3);
      context.textAlign = 'center';
      context.font = `900 ${unit * 0.6}px system-ui`;
      context.fillStyle = '#fff';
      const { x, y } = screen({ x: 0, y: 1.25 });
      context.fillText(banner.text, x, y);
      context.globalAlpha = 1;
    }
  }
}

function path(context: Context, points: Point[], unit: number) {
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const [color, width] of [['rgba(120, 72, 30, 0.85)', 0.46], ['rgba(214, 170, 110, 0.75)', 0.34]] as const) {
    context.strokeStyle = color;
    context.lineWidth = unit * width;
    context.beginPath();
    points.forEach((p, i) => (i === 0 ? context.moveTo(p.x, p.y) : context.lineTo(p.x, p.y)));
    context.stroke();
  }
}

function nest(context: Context, at: Point, unit: number) {
  context.fillStyle = '#92400e';
  context.beginPath();
  context.ellipse(at.x, at.y + unit * 0.12, unit * 0.5, unit * 0.34, 0, Math.PI, 0);
  context.fill();
  context.fillStyle = '#1c1917';
  context.beginPath();
  context.ellipse(at.x, at.y + unit * 0.08, unit * 0.18, unit * 0.12, 0, 0, Math.PI * 2);
  context.fill();
}

/** A checked blanket with a cookie for every life left. */
function picnic(context: Context, at: Point, unit: number, lives: number) {
  const side = unit * 0.24;
  const left = at.x - side * 3;
  const top = at.y - side * 1.5;
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 4; column++) {
      context.fillStyle = (row + column) % 2 ? '#f8fafc' : '#dc2626';
      context.fillRect(left + column * side, top + row * side, side, side);
    }
  }
  const spots = [[0.9, 0.9], [2.2, 0.8], [1.5, 1.6], [0.8, 2.2], [2.4, 2.1]];
  for (let i = 0; i < Math.min(lives, LIVES); i++) {
    const x = left + spots[i][0] * side;
    const y = top + spots[i][1] * side;
    context.fillStyle = '#b45309';
    context.beginPath();
    context.arc(x, y, side * 0.5, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#451a03';
    for (const [dx, dy] of [[-0.18, -0.12], [0.2, 0], [-0.05, 0.22]]) {
      context.fillRect(x + dx * side, y + dy * side, side * 0.14, side * 0.14);
    }
  }
}

/** An ant facing right, centred on the origin. `r` is about half its length. */
function drawAnt(context: Context, [rear, front]: [Color, Color], r: number, step: number) {
  context.lineCap = 'round';
  context.strokeStyle = COLORS[front][0];
  context.lineWidth = r * 0.16;
  context.beginPath();
  // Six legs, each side out of step with the other.
  for (const side of [-1, 1]) {
    for (let i = -1; i <= 1; i++) {
      const swing = Math.sin(step + i * 2 + (side > 0 ? Math.PI : 0)) * r * 0.25;
      context.moveTo(i * r * 0.25, 0);
      context.lineTo(i * r * 0.55 + swing * 0.5, side * r * 0.55);
      context.lineTo(i * r * 0.75 + swing, side * r * 0.9);
    }
    // Antennae
    context.moveTo(r * 0.85, side * r * 0.15);
    context.quadraticCurveTo(r * 1.35, side * r * 0.2, r * 1.45, side * r * 0.6);
  }
  context.stroke();

  context.lineWidth = r * 0.1;
  for (const [x, rx, ry, color] of [[-r * 0.65, 0.55, 0.42, rear], [0, 0.32, 0.26, front], [r * 0.65, 0.38, 0.34, front]] as const) {
    [context.fillStyle, context.strokeStyle] = COLORS[color];
    context.beginPath();
    context.ellipse(x, 0, r * rx, r * ry, 0, 0, Math.PI * 2);
    context.fill();
    context.stroke();
  }
  context.fillStyle = '#fff';
  for (const side of [-1, 1]) context.fillRect(r * 0.75, side * r * 0.16 - r * 0.07, r * 0.14, r * 0.14);
}

function splat(context: Context, at: Point, r: number, age: number) {
  context.globalAlpha = (1 - age) * 0.9;
  context.fillStyle = '#1c1917';
  context.beginPath();
  context.ellipse(at.x, at.y, r * 1.1, r * 0.7, 0, 0, Math.PI * 2);
  context.fill();
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2 + 0.4;
    const reach = r * (1.2 + (i % 3) * 0.45);
    context.beginPath();
    context.arc(at.x + Math.cos(angle) * reach, at.y + Math.sin(angle) * reach, r * (0.12 + (i % 2) * 0.1), 0, Math.PI * 2);
    context.fill();
  }
  context.globalAlpha = 1;
}

/** A comic-book impact star. */
function burst(context: Context, x: number, y: number, r: number, strength: number) {
  context.globalAlpha = strength;
  glow(context, x, y, r * 1.4, 'rgba(253, 224, 71, 0.7)');
  context.strokeStyle = '#fef08a';
  context.lineWidth = r * 0.09;
  context.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2;
    context.moveTo(x + Math.cos(angle) * r * 0.6, y + Math.sin(angle) * r * 0.6);
    context.lineTo(x + Math.cos(angle) * r * (i % 2 ? 1 : 1.35), y + Math.sin(angle) * r * (i % 2 ? 1 : 1.35));
  }
  context.stroke();
  context.globalAlpha = 1;
}
