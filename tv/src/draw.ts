/** Draws the player's stick figure and the orbs. Body units are shoulder widths from mid-shoulders. */

import { BONES, type Point } from '../../src/game.ts';
import type { Joints } from '../../shared/protocol.ts';
import { HIT_RADIUS, LEAD_MS, type Orb } from '../../shared/rules.ts';

export type Flash = Point & { text: string; at: number };

const FLASH_MS = 600;

export function draw(canvas: HTMLCanvasElement, joints: Joints, orbs: Orb[], flashes: Flash[], now: number) {
  const width = (canvas.width = canvas.clientWidth);
  const height = (canvas.height = canvas.clientHeight);
  const context = canvas.getContext('2d')!;
  const unit = Math.min(width / 6, height / 5);
  const screen = (p: Point) => ({ x: width / 2 + p.x * unit, y: height * 0.45 + p.y * unit });

  const circle = (p: Point, radius: number) => {
    const { x, y } = screen(p);
    context.beginPath();
    context.arc(x, y, radius * unit, 0, Math.PI * 2);
  };

  context.lineCap = 'round';
  context.strokeStyle = '#4ade80';
  context.lineWidth = unit * 0.08;
  for (const [a, b] of BONES) {
    if (!joints[a] || !joints[b]) continue;
    const from = screen(joints[a]);
    const to = screen(joints[b]);
    context.beginPath();
    context.moveTo(from.x, from.y);
    context.lineTo(to.x, to.y);
    context.stroke();
  }

  context.fillStyle = '#facc15';
  for (const wrist of [joints[15], joints[16]]) {
    if (!wrist) continue;
    circle(wrist, 0.13);
    context.fill();
  }

  for (const orb of orbs) {
    const progress = 1 - (orb.beatAt - now) / LEAD_MS;
    if (progress < 0) continue;
    context.globalAlpha = Math.min(1, 0.25 + progress * 0.6);
    context.fillStyle = '#ec4899';
    circle(orb, HIT_RADIUS * Math.min(1, 0.3 + progress * 0.7));
    context.fill();
    // The ring closes onto the orb exactly on the beat.
    context.globalAlpha = 1;
    context.strokeStyle = '#fff';
    context.lineWidth = 4;
    circle(orb, HIT_RADIUS * (1 + Math.max(0, 1 - progress) * 1.5));
    context.stroke();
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
