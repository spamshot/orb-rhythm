/**
 * Pretends to be a phone, to try the TV page without one. By default it punches at orb spots. With
 * `slice` it sweeps both hands back and forth, and with `left` or `right` it holds that hand on that
 * side's menu card.
 */

import { WebSocket } from 'ws';

import { PORT, type PoseMessage, type TvMessage } from '../shared/protocol.ts';
import { PUNCH_SPOTS } from '../src/punch.ts';

const socket = new WebSocket(`ws://localhost:${PORT}/ws?role=phone`);
let frame = 0;
const act = process.argv[2];

/** Where the hands are, when not punching. */
function hands() {
  if (act === 'slice') {
    const sweep = Math.sin(Date.now() / 250) * 1.8;
    return { 15: { x: sweep, y: -0.6 }, 16: { x: -sweep, y: 0 } };
  }
  if (act === 'left') return { 15: { x: -1.7, y: 0 }, 16: { x: 0.6, y: 1.6 } };
  if (act === 'right') return { 15: { x: -0.6, y: 1.6 }, 16: { x: 1.7, y: 0 } };
  return null;
}

socket.on('message', (data) => {
  const message = JSON.parse(data.toString()) as TvMessage;
  if (message.type === 'ping') socket.send(JSON.stringify({ type: 'pong', sentAt: message.sentAt, t: Date.now() }));
});

socket.on('open', () => {
  setInterval(() => {
    // The left hand stays on one spot for two seconds, then moves to the next.
    const spot = PUNCH_SPOTS[Math.floor(frame++ / 40) % PUNCH_SPOTS.length];
    const pose: PoseMessage = {
      type: 'pose', t: Date.now(), sentAt: Date.now(), poseMs: 0, cameraMs: 0, bridgeMs: 0, punchMode: true, // The left fist punches during the second half of each spot.
      punched: { left: frame % 40 > 20, right: false },
      speed: { left: 6, right: 0 },
      joints: {
        11: { x: -0.5, y: 0 }, 12: { x: 0.5, y: 0 }, 13: { x: -0.9, y: 0.4 }, 14: { x: 0.9, y: 0.4 },
        15: spot, 16: { x: 1, y: -0.05 }, ...hands(), 23: { x: -0.35, y: 1.3 }, 24: { x: 0.35, y: 1.3 },
        25: { x: -0.4, y: 2.2 }, 26: { x: 0.4, y: 2.2 },
      },
    };
    socket.send(JSON.stringify(pose));
  }, 50);
});
socket.on('close', () => process.exit(0));
