/**
 * Lets a player pick a button from across the room by holding a hand on it. Only buttons marked
 * `data-hold` take part, and the fill shows how long is left.
 */

import type { Joints } from '../../shared/protocol.ts';
import { HANDS } from '../../shared/rules.ts';
import { CHEST, unitSize } from './draw.ts';

const HOLD_MS = 1200;

export type Hold = { button: HTMLElement | null; since: number; locked: boolean };

/** Locked until no hand is on a button, so a new screen is not picked by a hand already there. */
export const newHold = (): Hold => ({ button: null, since: 0, locked: true });

export function updateHold(hold: Hold, canvas: HTMLCanvasElement, joints: Joints, now: number): Hold {
  const unit = unitSize(canvas.clientWidth, canvas.clientHeight);
  const hands = HANDS.flatMap(({ wrist }) => {
    const p = joints[wrist];
    return p ? [{ x: canvas.clientWidth / 2 + p.x * unit, y: canvas.clientHeight * CHEST + p.y * unit }] : [];
  });
  const button = [...document.querySelectorAll<HTMLElement>('[data-hold]')].find((element) => {
    const box = element.getBoundingClientRect();
    return hands.some((h) => h.x >= box.left && h.x <= box.right && h.y >= box.top && h.y <= box.bottom);
  }) ?? null;

  if (button !== hold.button) {
    hold.button?.style.removeProperty('--hold');
    return { button, since: now, locked: hold.locked && button !== null };
  }
  if (!button || hold.locked) return { ...hold, locked: hold.locked && button !== null };

  const done = (now - hold.since) / HOLD_MS;
  button.style.setProperty('--hold', `${Math.min(100, done * 100)}%`);
  if (done < 1) return hold;
  button.style.removeProperty('--hold');
  button.click();
  return { ...hold, locked: true };
}
