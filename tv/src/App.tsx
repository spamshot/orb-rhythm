import { useEffect, useRef, useState } from 'react';

import { PORT, type Joints, type PeersMessage, type PhoneMessage, type TvMessage } from '../../shared/protocol.ts';
import {
  addResult, BEAT_MS, clockOffset, DEFAULT_HIP_Y, hipY, isMissed, isTooSlow, judge, LEAD_MS, makeOrb, newScore,
  type Orb,
} from '../../shared/rules.ts';
import { smoother } from '../../shared/smooth.ts';
import { median, push } from './delay.ts';
import { draw, type Flash } from './draw.ts';

const FACING_MS = 120;

/** Everything that changes many times a second lives here, outside React state. */
type Game = {
  joints: Joints;
  hips: number;
  offset: number;
  bestTrip: number;
  startedAt: number | null;
  nextId: number;
  nextBeat: number;
  orbs: Orb[];
  flashes: Flash[];
  /** When each hand was last swinging. */
  swung: { left: number; right: number };
  /** The last target that got a "Too slow", so it says so once. */
  slowId: number;
  lastSpeed: number;
  steady: ReturnType<typeof smoother>;
};

const newGame = (): Game => ({
  joints: {}, hips: DEFAULT_HIP_Y, offset: 0, bestTrip: Infinity,
  startedAt: null, nextId: 0, nextBeat: 0, orbs: [], flashes: [],
  swung: { left: 0, right: 0 },
  slowId: -1,
  lastSpeed: 0,
  steady: smoother(),
});

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const game = useRef(newGame());
  const audio = useRef<AudioContext | null>(null);
  const [score, setScore] = useState(newScore());
  const [phone, setPhone] = useState(false);
  const [connected, setConnected] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [seen, setSeen] = useState(false);
  const [address, setAddress] = useState('');
  const [backgrounds, setBackgrounds] = useState<string[]>([]);
  const [round, setRound] = useState(0);
  const [canExit, setCanExit] = useState(false);
  const link = useRef<WebSocket | null>(null);
  const timings = useRef({ phone: [] as number[], wifi: [] as number[], pose: [] as number[], camera: [] as number[], bridge: [] as number[], frames: 0 });
  const [delay, setDelay] = useState('');
  // The socket handler is created once, so it reaches the latest start and stop through a ref.
  const controls = useRef({ start: () => {}, stop: () => {} });

  useEffect(() => {
    let socket: WebSocket;
    let retry = 0;
    let closed = false;

    const connect = () => {
      socket = new WebSocket(`ws://${location.host}/ws?role=tv`);
      link.current = socket;
      socket.onopen = () => {
        setConnected(true);
        // Asked on every connection: the address may not exist yet when the computer is still starting.
        fetch('/info')
          .then((r) => r.json())
          .then((info: { addresses: string[]; backgrounds: string[]; canExit?: boolean }) => {
            setAddress(info.addresses[0] ?? '');
            setBackgrounds(info.backgrounds ?? []);
            setCanExit(info.canExit ?? false);
          })
          .catch(() => {});
      };
      socket.onclose = (event) => {
        setConnected(false);
        setPhone(false);
        // 4000 means another TV page took over; do not fight it for the connection.
        if (!closed && event.code !== 4000) retry = window.setTimeout(connect, 1000);
      };
      socket.onmessage = (event) => {
        const message = JSON.parse(event.data) as PhoneMessage | PeersMessage;
        const state = game.current;
        const now = Date.now();
        if (message.type === 'peers') {
          setPhone(message.phone);
          state.bestTrip = Infinity;
          if (!message.phone) {
            state.joints = {};
            state.steady = smoother();
            setSeen(false);
          }
        } else if (message.type === 'control') {
          if (message.playing) controls.current.start();
          else controls.current.stop();
        } else if (message.type === 'pong') {
          // The fastest round trip gives the most trustworthy clock offset.
          const trip = now - message.sentAt;
          if (trip <= state.bestTrip) {
            state.bestTrip = trip;
            state.offset = clockOffset(message.sentAt, message.t, now);
          }
        } else if (message.type === 'pose') {
          state.joints = state.steady(message.joints, message.t);
          for (const side of ['left', 'right'] as const) {
            if (!message.punched[side]) continue;
            state.swung[side] = now;
            state.lastSpeed = message.speed[side];
          }
          state.hips = hipY(message) ?? state.hips;
          setSeen(Object.keys(message.joints).length > 0);
          const at = message.t - state.offset;
          if (state.bestTrip < Infinity) {
            push(timings.current.phone, message.sentAt - message.t);
            push(timings.current.pose, message.poseMs);
            push(timings.current.camera, message.cameraMs);
            push(timings.current.bridge, message.bridgeMs);
            push(timings.current.wifi, Math.max(0, now - (message.sentAt - state.offset)));
          }
          const slow = state.orbs.find((o) => isTooSlow(o, message, at));
          if (slow && slow.id !== state.slowId) {
            state.slowId = slow.id;
            state.flashes.push({ x: slow.x, y: slow.y, at: now, orb: slow, text: 'Too slow' });
          }
          const orb = state.orbs.find((o) => judge(o, message, at));
          if (!orb) return;
          const grade = judge(orb, message, at)!;
          state.orbs = state.orbs.filter((o) => o !== orb);
          state.flashes.push({ x: orb.x, y: orb.y, at: now, orb, text: grade === 'perfect' ? 'Perfect' : 'Good' });
          setScore((s) => addResult(s, grade, orb.kind));
        }
      };
    };
    connect();

    const ping = window.setInterval(() => {
      const message: TvMessage = { type: 'ping', sentAt: Date.now() };
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
    }, 2000);

    return () => {
      closed = true;
      clearTimeout(retry);
      clearInterval(ping);
      socket.close();
    };
  }, []);

  useEffect(() => {
    const report = window.setInterval(() => {
      const { phone: onPhone, wifi, pose, camera, bridge, frames } = timings.current;
      timings.current.frames = 0;
      const a = median(onPhone);
      const b = median(wifi);
      setDelay(onPhone.length === 0 ? '' : `Delay ${Math.round(a + b)} ms (phone ${Math.round(a)}: camera ${median(camera)}, tracking ${median(pose)}, app ${median(bridge)}; Wi-Fi ${Math.round(b)}) · TV ${frames} fps · last punch speed ${game.current.lastSpeed.toFixed(1)}`);
    }, 1000);
    return () => clearInterval(report);
  }, []);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      timings.current.frames += 1;
      const state = game.current;
      const now = Date.now();
      if (state.startedAt !== null) {
        // Add the next orb once it is due to appear.
        let orb = makeOrb(state.nextId, state.startedAt, state.hips);
        while (orb.beatAt - LEAD_MS <= now) {
          state.orbs.push(orb);
          orb = makeOrb(++state.nextId, state.startedAt, state.hips);
        }
        const context = audio.current;
        if (context && now >= state.nextBeat) {
          click(context);
          state.nextBeat += BEAT_MS;
        }
        const missed = state.orbs.filter((o) => isMissed(o, now));
        if (missed.length > 0) {
          state.orbs = state.orbs.filter((o) => !missed.includes(o));
          for (const o of missed) {
            state.flashes.push({ x: o.x, y: o.y, at: now, orb: o, text: 'Miss' });
            setScore((s) => addResult(s, 'miss'));
          }
        }
      }
      state.flashes = state.flashes.filter((f) => now - f.at < 1000);
      // A swinging glove faces the screen.
      const facing = (at: number) => (now - at < FACING_MS ? 1 : 0);
      const forward = { left: facing(state.swung.left), right: facing(state.swung.right) };
      if (canvas.current) draw(canvas.current, state.joints, forward, state.orbs, state.flashes, now);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  const start = () => {
    audio.current ??= new AudioContext();
    const state = game.current;
    // Count in for two beats before the first orb appears.
    const firstBeat = Date.now() + LEAD_MS + BEAT_MS * 2;
    state.startedAt = firstBeat;
    state.nextBeat = firstBeat - BEAT_MS * 4;
    while (state.nextBeat < Date.now()) state.nextBeat += BEAT_MS;
    state.nextId = 0;
    state.orbs = [];
    setScore(newScore());
    setRound((r) => r + 1);
    setPlaying(true);
  };

  const stop = () => {
    game.current.startedAt = null;
    game.current.orbs = [];
    setPlaying(false);
  };

  // A TV remote's left and right arrows move between the buttons; its centre button presses them.
  useEffect(() => {
    const move = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const buttons = [...document.querySelectorAll('button')];
      const step = event.key === 'ArrowRight' ? 1 : -1;
      const next = buttons.indexOf(document.activeElement as HTMLButtonElement) + step;
      buttons[Math.min(buttons.length - 1, Math.max(0, next))]?.focus();
      event.preventDefault();
    };
    window.addEventListener('keydown', move);
    return () => window.removeEventListener('keydown', move);
  }, []);

  const exit = () => {
    fetch('/exit', { method: 'POST', headers: { 'x-orb': 'exit' } }).catch(() => {});
  };

  controls.current = { start, stop };

  // Tell the phone whether a game is running, including when it has just joined.
  useEffect(() => {
    const message: TvMessage = { type: 'state', playing };
    if (link.current?.readyState === WebSocket.OPEN) link.current.send(JSON.stringify(message));
  }, [playing, phone]);

  // Each game moves on to the next image.
  const background = backgrounds[Math.max(0, round - 1) % backgrounds.length];

  return (
    <>
      {background && <div className="backdrop" style={{ backgroundImage: `url("${background}")` }} />}
      <canvas ref={canvas} />
      <div className="hud">
        <div className="points">{score.points}</div>
        <div>Combo {score.combo} · Best {score.bestCombo}</div>
        <div>Hits {score.hits} · Misses {score.misses}</div>
      </div>
      {phone && <div className="delay">{delay}</div>}
      <div className="panel">
        {!connected && <p>Cannot reach the game server. If this page is open twice, close the other one.</p>}
        {connected && !phone && (
          <p>
            In the phone app, enter <b>{address || 'this computer’s address'}</b> and tap Connect
            (port {PORT}).
            {/* A TV stick or Pi shows its own page, and has no cable to the phone. */}
            {!canExit && <> Over a USB cable, use <b>localhost</b>.</>}
          </p>
        )}
        {phone && !seen && <p>Phone connected. Step back until your shoulders are in view.</p>}
        <button autoFocus onClick={playing ? stop : start}>{playing ? 'Stop' : 'Start'}</button>
        {/* Hidden during a game, so it is not pressed by mistake. */}
        {canExit && !playing && <button className="exit" onClick={exit}>Exit</button>}
      </div>
    </>
  );
}

function click(context: AudioContext) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.frequency.value = 880;
  gain.gain.setValueAtTime(0.3, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.08);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.1);
}
