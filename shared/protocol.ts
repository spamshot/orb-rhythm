/** Messages between the phone (controller) and the TV (game screen), relayed by server/server.ts. */

import type { Point } from '../src/game.ts';

export const PORT = 8787;

/** A body point in shoulder widths from the middle of the shoulders, already mirrored. Y is down. */
export type Joints = Record<number, Point>;

export type PoseMessage = {
  type: 'pose';
  /** When the camera frame was taken, on the phone's clock (ms). */
  t: number;
  joints: Joints;
  punched: { left: boolean; right: boolean };
  punchMode: boolean;
};

export type PhoneMessage = PoseMessage | { type: 'pong'; sentAt: number; t: number };
export type TvMessage = { type: 'ping'; sentAt: number };
/** Sent by the server whenever someone joins or leaves. */
export type PeersMessage = { type: 'peers'; phone: boolean; tv: boolean };
