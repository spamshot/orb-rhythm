/** The phone's side of the connection: turns landmarks into body coordinates and sends them to the TV. */

import { useEffect, useRef, useState } from 'react';

import { PORT, type ControlMessage, type Joints, type PeersMessage, type PoseMessage, type TvMessage } from '../shared/protocol';
import { toBody, type Anchor } from './body';
import type { Size } from './game';

export type LinkStatus = 'off' | 'connecting' | 'waiting for TV' | 'connected';

export function useTvLink(host: string | null) {
  const [status, setStatus] = useState<LinkStatus>('off');
  const [playing, setPlaying] = useState(false);
  const socket = useRef<WebSocket | null>(null);
  const anchor = useRef<Anchor | null>(null);

  useEffect(() => {
    if (!host) return;
    let retry: ReturnType<typeof setTimeout>;
    let closed = false;

    const connect = () => {
      setStatus('connecting');
      const ws = new WebSocket(`ws://${host}:${PORT}/ws?role=phone`);
      socket.current = ws;
      ws.onmessage = (event) => {
        const message = JSON.parse(event.data) as TvMessage | PeersMessage;
        if (message.type === 'peers') setStatus(message.tv ? 'connected' : 'waiting for TV');
        else if (message.type === 'state') setPlaying(message.playing);
        else ws.send(JSON.stringify({ type: 'pong', sentAt: message.sentAt, t: Date.now() }));
      };
      ws.onclose = () => {
        if (closed) return;
        setStatus('connecting');
        retry = setTimeout(connect, 1500);
      };
    };
    connect();

    return () => {
      closed = true;
      clearTimeout(retry);
      socket.current?.close();
      socket.current = null;
      setStatus('off');
    };
  }, [host]);

  const send = (landmarks: number[], size: Size, message: Omit<PoseMessage, 'type' | 'joints' | 'sentAt'>, flip: boolean, depths: number[]) => {
    const ws = socket.current;
    if (ws?.readyState !== WebSocket.OPEN) return;
    const body = toBody(landmarks, size, anchor.current, flip, depths);
    anchor.current = body.anchor;
    const joints: Joints = body.joints;
    ws.send(JSON.stringify({ type: 'pose', ...message, sentAt: Date.now(), joints } satisfies PoseMessage));
  };

  const setGame = (next: boolean) => {
    const message: ControlMessage = { type: 'control', playing: next };
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(message));
  };

  return { status, playing, send, setGame };
}
