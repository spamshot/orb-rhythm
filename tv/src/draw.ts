/** Draws the player's stick figure and the orbs. Body units are shoulder widths from mid-shoulders. */

import { BONES, type Point } from '../../src/game.ts';
import type { Joints } from '../../shared/protocol.ts';
import { HIT_RADIUS, LEAD_MS, type Orb } from '../../shared/rules.ts';

export type Flash = Point & { text: string; at: number };

const FLASH_MS = 600;
const MAX_WIDTH = 960;

export function draw(canvas: HTMLCanvasElement, joints: Joints, orbs: Orb[], flashes: Flash[], now: number) {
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
  const unit = Math.min(width / 6, height / 5);
  const screen = (p: Point) => ({ x: width / 2 + p.x * unit, y: height * 0.45 + p.y * unit });

  const circle = (p: Point, radius: number) => {
    const { x, y } = screen(p);
    context.beginPath();
    context.arc(x, y, radius * unit, 0, Math.PI * 2);
  };

  drawPlayer(context, joints, screen, unit);

  for (const orb of orbs) {
    const progress = 1 - (orb.beatAt - now) / LEAD_MS;
    if (progress < 0) continue;
    const { x, y } = screen(orb);
    const radius = HIT_RADIUS * unit * Math.min(1, 0.3 + progress * 0.7);
    context.globalAlpha = Math.min(1, 0.35 + progress * 0.65);
    // Gradients rather than canvas shadows, which are slow on a Raspberry Pi.
    glow(context, x, y, radius * 1.8, 'rgba(236, 72, 153, 0.7)');
    const fill = context.createRadialGradient(x - radius * 0.3, y - radius * 0.3, 0, x, y, radius);
    fill.addColorStop(0, '#ffe4f3');
    fill.addColorStop(0.45, '#f472b6');
    fill.addColorStop(1, '#be185d');
    context.fillStyle = fill;
    circle(orb, radius / unit);
    context.fill();
    // The ring closes onto the orb exactly on the beat.
    context.globalAlpha = 1;
    context.strokeStyle = '#fff';
    context.lineWidth = Math.max(2, unit * 0.02);
    circle(orb, HIT_RADIUS * (1 + Math.max(0, 1 - progress) * 1.5));
    context.stroke();
  }

  for (const flash of flashes) {
    if (flash.text !== 'Miss') burst(context, screen(flash), (now - flash.at) / FLASH_MS, unit);
  }
  context.textAlign = 'center';
  context.font = `800 ${unit * 0.3}px system-ui`;
  for (const flash of flashes) {
    const age = (now - flash.at) / FLASH_MS;
    if (age > 1) continue;
    const { x, y } = screen(flash);
    context.globalAlpha = 1 - age;
    context.fillStyle = flash.text === 'Miss' ? '#94a3b8' : '#fde047';
    context.fillText(flash.text, x, y - age * unit * 0.4);
    context.globalAlpha = 1;
  }
}

type ToScreen = (p: Point) => Point;

/** A neon stick figure: a wide faint stroke under a thin bright one. */
function drawPlayer(context: CanvasRenderingContext2D, joints: Joints, screen: ToScreen, unit: number) {
  const path = new Path2D();
  for (const [a, b] of BONES) {
    if (!joints[a] || !joints[b]) continue;
    const from = screen(joints[a]);
    const to = screen(joints[b]);
    path.moveTo(from.x, from.y);
    path.lineTo(to.x, to.y);
  }
  // Body coordinates are centred on the shoulders, so the head sits just above the origin.
  if (joints[11] && joints[12]) {
    const head = screen({ x: 0, y: -0.55 });
    path.moveTo(head.x + unit * 0.28, head.y);
    path.arc(head.x, head.y, unit * 0.28, 0, Math.PI * 2);
  }

  context.lineCap = 'round';
  for (const [width, color] of [[0.22, 'rgba(34, 211, 238, 0.25)'], [0.11, '#22d3ee'], [0.035, '#ecfeff']] as const) {
    context.lineWidth = unit * width;
    context.strokeStyle = color;
    context.stroke(path);
  }

  for (const wrist of [joints[15], joints[16]]) {
    if (!wrist) continue;
    const { x, y } = screen(wrist);
    glow(context, x, y, unit * 0.3, 'rgba(250, 204, 21, 0.9)');
    context.fillStyle = '#fef08a';
    context.beginPath();
    context.arc(x, y, unit * 0.12, 0, Math.PI * 2);
    context.fill();
  }
}

function glow(context: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string) {
  const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  context.fillStyle = gradient;
  context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

/** A ring and sparks flying out from an orb that was hit. `age` runs from 0 to 1. */
function burst(context: CanvasRenderingContext2D, at: Point, age: number, unit: number) {
  if (age > 1) return;
  const spread = HIT_RADIUS * unit * (1 + age * 1.6);
  context.globalAlpha = 1 - age;
  context.strokeStyle = '#f9a8d4';
  context.lineWidth = unit * 0.06 * (1 - age) + 1;
  context.beginPath();
  context.arc(at.x, at.y, spread, 0, Math.PI * 2);
  context.stroke();
  context.fillStyle = '#fef08a';
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    context.beginPath();
    context.arc(at.x + Math.cos(angle) * spread * 1.25, at.y + Math.sin(angle) * spread * 1.25, unit * 0.05 * (1 - age), 0, Math.PI * 2);
    context.fill();
  }
  context.globalAlpha = 1;
}
