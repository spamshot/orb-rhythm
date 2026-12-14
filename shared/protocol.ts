/** Messages between the phone (controller) and the TV (game screen), relayed by server/server.ts. */

import type { Point } from '../src/game.ts';

export const PORT = 8787;

/** A body point in shoulder widths from the middle of the shoulders, already mirrored. Y is down. */
export type Joints = Record<number, Point>;

export type PoseMessage = {
  type: 'pose';
  /** When the camera frame was taken, on the phone's clock (ms). */
  t: number;
  /** When the message left the phone, on the same clock. */
  sentAt: number;
  /** How long body tracking took for this frame. */
  poseMs: number;
  /** How old the frame was when tracking began, and how long the result took to reach JavaScript. */
  cameraMs: number;
  bridgeMs: number;
  joints: Joints;
  punched: { left: boolean; right: boolean };
  /** How fast each hand's last punch was, see MIN_SPEED. */
  speed: { left: number; right: number };
  punchMode: boolean;
};

/** The phone's Start/Stop button. */
export type ControlMessage = { type: 'control'; playing: boolean };

export type PhoneMessage = PoseMessage | ControlMessage | { type: 'pong'; sentAt: number; t: number };
/** `state` keeps the phone's button in step with the game. */
export type TvMessage = { type: 'ping'; sentAt: number } | { type: 'state'; playing: boolean };
/** Sent by the server whenever someone joins or leaves. */
export type PeersMessage = { type: 'peers'; phone: boolean; tv: boolean };
