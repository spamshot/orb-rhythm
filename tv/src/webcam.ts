/**
 * Uses this computer's webcam as the controller: tracks the body in the browser and sends the same
 * messages the phone does, so the games cannot tell the difference. The video stays on this computer.
 */

import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';

import type { PoseMessage, TvMessage } from '../../shared/protocol.ts';
import { toBody, type Anchor } from '../../src/body.ts';
import { hasPunched, newArm, readArm, SIDES, track } from '../../src/punch.ts';

/** `onEnd` is called if something else, such as a phone, takes over as the controller. */
export async function startWebcam(video: HTMLVideoElement, onEnd: () => void): Promise<void> {
  const stream = await navigator.mediaDevices.getUserMedia({
    // 16 by 9, which is the widest view most webcams have.
    video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 30 } },
    audio: false,
  });
  try {
    video.srcObject = stream;
    await video.play();
    const tracker = await createTracker();
    connect(video, stream, tracker, onEnd);
  } catch (error) {
    stream.getTracks().forEach((t) => t.stop());
    throw error;
  }
}

/** On the graphics chip if it will, which is several times quicker. */
async function createTracker() {
  const files = await FilesetResolver.forVisionTasks('/webcam');
  const create = (delegate: 'GPU' | 'CPU') =>
    PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: '/webcam/pose_landmarker_lite.task', delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
    });
  return create('GPU').catch(() => create('CPU'));
}

function connect(video: HTMLVideoElement, stream: MediaStream, tracker: PoseLandmarker, onEnd: () => void) {
  const socket = new WebSocket(`ws://${location.host}/ws?role=phone`);
  let anchor: Anchor | null = null;
  const arms = { left: newArm(), right: newArm() };
  let frame = 0;

  const step: VideoFrameRequestCallback = (now, metadata) => {
    frame = video.requestVideoFrameCallback(step);
    if (socket.readyState !== WebSocket.OPEN) return;
    const began = performance.now();
    const found = tracker.detectForVideo(video, now).landmarks[0] ?? [];
    const poseMs = performance.now() - began;

    const landmarks = found.flatMap((p) => [p.x, p.y, p.visibility ?? 0]);
    const depths = found.map((p) => p.z);
    const size = { width: video.videoWidth, height: video.videoHeight };
    const time = Date.now();
    for (const side of SIDES) arms[side] = track(arms[side], readArm(landmarks, depths, size, side), time);
    // A webcam's picture is not mirrored, so the body is flipped to move like a mirror.
    const body = toBody(landmarks, size, anchor, true, depths);
    anchor = body.anchor;

    const age = Math.max(0, began - (metadata.captureTime ?? now));
    const message: PoseMessage = {
      type: 'pose',
      t: Math.round(time - age - poseMs),
      sentAt: time,
      poseMs: Math.round(poseMs),
      cameraMs: Math.round(age),
      bridgeMs: 0,
      joints: body.joints,
      punched: { left: hasPunched(arms.left, time), right: hasPunched(arms.right, time) },
      speed: { left: arms.left.speed, right: arms.right.speed },
      punchMode: true,
    };
    socket.send(JSON.stringify(message));
  };

  socket.onopen = () => {
    frame = video.requestVideoFrameCallback(step);
  };
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data) as TvMessage;
    if (message.type === 'ping') socket.send(JSON.stringify({ type: 'pong', sentAt: message.sentAt, t: Date.now() }));
  };
  socket.onclose = () => {
    video.cancelVideoFrameCallback(frame);
    stream.getTracks().forEach((t) => t.stop());
    tracker.close();
    onEnd();
  };
}
