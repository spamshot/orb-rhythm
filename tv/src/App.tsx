import { useEffect, useRef, useState, type ReactNode } from 'react';

import { PORT, type Joints, type PeersMessage, type PhoneMessage, type TvMessage } from '../../shared/protocol.ts';
import {
  addResult, BEAT_MS, clockOffset, DEFAULT_HIP_Y, hipY, isMissed, isTooSlow, judge, LEAD_MS, makeOrb, newScore,
  HANDS, type Orb,
} from '../../shared/rules.ts';
import {
  addDrop, addSlice, BURNT_PENALTY, crosses, follow, isDropped, position, READY_MS, ROUND_MS, swipe, toss, wave,
  type Item,
} from '../../shared/slice.ts';
import { smoother } from '../../shared/smooth.ts';
import { median, push } from './delay.ts';
import { draw, type Flash } from './draw.ts';
import { drawSlice, type Blades, type Cut, type Popup } from './drawSlice.ts';
import { newHold, updateHold } from './hold.ts';

const FACING_MS = 120;
/** No new tosses this close to the end, so the last ones can still be cut. */
const LAST_TOSS_MS = 2000;

type Mode = 'boxing' | 'slice';
/** Drawn here because a Raspberry Pi has no emoji font. */
const GLOVE = (
  <svg className="icon" viewBox="0 0 48 48">
    <rect x="13" y="34" width="22" height="11" rx="3" fill="#f8fafc" />
    <rect x="8" y="3" width="32" height="34" rx="14" fill="#ef4444" />
    <ellipse cx="23" cy="28" rx="13" ry="6" fill="#dc2626" stroke="#7f1d1d" strokeWidth="2" transform="rotate(-15 23 28)" />
  </svg>
);
const WAFFLE = (
  <svg className="icon" viewBox="0 0 48 48">
    <rect x="3" y="3" width="42" height="42" rx="10" fill="#f59e0b" stroke="#b45309" strokeWidth="4" />
    <path d="M17 6v36M31 6v36M6 17h36M6 31h36" stroke="#92400e" strokeWidth="4" />
    <rect x="18" y="18" width="12" height="10" rx="2" fill="#fef08a" />
  </svg>
);
const GAMES: { mode: Mode; name: string; about: string; icon: ReactNode }[] = [
  { mode: 'boxing', name: 'Boxing', about: 'Punch the targets on the beat', icon: GLOVE },
  { mode: 'slice', name: 'Syrup Slice', about: 'Slice pancakes and waffles. Leave the burnt ones!', icon: WAFFLE },
];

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
  screen: 'menu' | Mode;
  /** The game the phone's Start button plays from the menu. */
  lastMode: Mode;
  /** Syrup Slice: when the round ends, the food in the air and what has been cut. */
  endsAt: number;
  items: Item[];
  nextItem: number;
  nextToss: number;
  blades: Blades;
  cuts: Cut[];
  popups: Popup[];
  /** The phone clock of the newest frame, and when it arrived. */
  seenAt: { phone: number; tv: number };
  hold: ReturnType<typeof newHold>;
};

const newGame = (): Game => ({
  joints: {}, hips: DEFAULT_HIP_Y, offset: 0, bestTrip: Infinity,
  startedAt: null, nextId: 0, nextBeat: 0, orbs: [], flashes: [],
  swung: { left: 0, right: 0 },
  slowId: -1,
  lastSpeed: 0,
  steady: smoother(),
  screen: 'menu',
  lastMode: 'boxing',
  endsAt: 0, items: [], nextItem: 0, nextToss: 0, blades: { left: [], right: [] }, cuts: [], popups: [],
  seenAt: { phone: 0, tv: 0 },
  hold: newHold(),
});

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const game = useRef(newGame());
  const audio = useRef<AudioContext | null>(null);
  const [score, setScore] = useState(newScore());
  const [phone, setPhone] = useState(false);
  const [connected, setConnected] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [mode, setMode] = useState<'menu' | Mode>('menu');
  const [secondsLeft, setSecondsLeft] = useState(ROUND_MS / 1000);
  const [finished, setFinished] = useState(false);
  const [seen, setSeen] = useState(false);
  const [address, setAddress] = useState('');
  const [backgrounds, setBackgrounds] = useState<string[]>([]);
  const [round, setRound] = useState(0);
  const [canExit, setCanExit] = useState(false);
  const link = useRef<WebSocket | null>(null);
  const timings = useRef({ phone: [] as number[], wifi: [] as number[], pose: [] as number[], camera: [] as number[], bridge: [] as number[], frames: 0 });
  const [delay, setDelay] = useState('');
  /** Moves the knives to the hands in a new frame and cuts whatever a quick one passed through. */
  const cutFood = (state: Game, joints: Joints, t: number, now: number) => {
    for (const { side, wrist } of HANDS) {
      state.blades[side] = follow(state.blades[side], joints[wrist], t);
      // A lost hand must not keep cutting along its last stroke.
      const stroke = joints[wrist] ? swipe(state.blades[side]) : null;
      if (!stroke || state.startedAt === null) continue;
      // Judged against where the food is on screen now, which is what the player is aiming at.
      const hit = state.items.filter((i) => now >= i.tossedAt && crosses(stroke.from, stroke.to, position(i, now)));
      if (hit.length === 0) continue;
      state.items = state.items.filter((i) => !hit.includes(i));
      const angle = Math.atan2(stroke.to.y - stroke.from.y, stroke.to.x - stroke.from.x);
      for (const item of hit) {
        const at = position(item, now);
        const burnt = item.food === 'burnt';
        state.cuts.push({ ...at, food: item.food, at: now, angle, id: item.id });
        state.popups.push({
          ...at, at: now,
          text: burnt ? `Burnt! −${BURNT_PENALTY}` : hit.length > 1 ? 'Short stack!' : 'Sliced',
          color: burnt ? '#f87171' : '#fde047',
        });
        if (audio.current) burnt ? buzz(audio.current) : splash(audio.current);
        setScore((s) => addSlice(s, item.food));
      }
    }
  };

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
            state.blades = { left: [], right: [] };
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
          state.seenAt = { phone: message.t, tv: now };
          if (state.screen === 'slice') {
            cutFood(state, message.joints, message.t, now);
            return;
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
      if (state.screen === 'boxing' && state.startedAt !== null) {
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
      if (state.screen === 'slice' && state.startedAt !== null) {
        if (now >= state.nextToss && now < state.endsAt - LAST_TOSS_MS) {
          const next = wave(now - state.startedAt);
          for (let i = 0; i < next.count + (next.burnt ? 1 : 0); i++) {
            // A moment apart, so they can be told apart.
            state.items.push(toss(state.nextItem++, now + i * 180, Math.random, i === next.count));
          }
          state.nextToss = now + next.wait;
        }
        const dropped = state.items.filter((i) => isDropped(i, now));
        if (dropped.length > 0) {
          state.items = state.items.filter((i) => !dropped.includes(i));
          for (const item of dropped) setScore((s) => addDrop(s, item.food));
        }
        setSecondsLeft(Math.max(0, Math.ceil((state.endsAt - now) / 1000)));
        if (now >= state.endsAt && state.items.length === 0) {
          state.startedAt = null;
          setPlaying(false);
          setFinished(true);
        }
      }
      state.flashes = state.flashes.filter((f) => now - f.at < 1000);
      state.cuts = state.cuts.filter((c) => now - c.at < 1000);
      state.popups = state.popups.filter((p) => now - p.at < 1000);
      const element = canvas.current;
      if (element && state.screen === 'slice') {
        // The phone's clock, carried forward from the newest frame, so trails fade between frames.
        const clock = state.seenAt.phone + (now - state.seenAt.tv);
        drawSlice(element, state.joints, state.blades, state.items, state.cuts, state.popups, now, clock);
      } else if (element) {
        // A swinging glove faces the screen.
        const facing = (at: number) => (now - at < FACING_MS ? 1 : 0);
        const forward = { left: facing(state.swung.left), right: facing(state.swung.right) };
        draw(element, state.joints, forward, state.orbs, state.flashes, now);
      }
      // Buttons can be picked by hand whenever no game is running.
      if (element && state.startedAt === null) state.hold = updateHold(state.hold, element, state.joints, now);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  const show = (next: 'menu' | Mode) => {
    const state = game.current;
    state.screen = next;
    state.startedAt = null;
    state.orbs = [];
    state.items = [];
    state.flashes = [];
    state.cuts = [];
    state.popups = [];
    state.hold = newHold();
    setMode(next);
    setPlaying(false);
    setFinished(false);
    setScore(newScore());
    setSecondsLeft(ROUND_MS / 1000);
  };

  const start = (chosen?: Mode) => {
    audio.current ??= new AudioContext();
    const state = game.current;
    const next = chosen ?? (state.screen === 'menu' ? state.lastMode : state.screen);
    show(next);
    state.lastMode = next;
    if (next === 'boxing') {
      // Count in for two beats before the first orb appears.
      const firstBeat = Date.now() + LEAD_MS + BEAT_MS * 2;
      state.startedAt = firstBeat;
      state.nextBeat = firstBeat - BEAT_MS * 4;
      while (state.nextBeat < Date.now()) state.nextBeat += BEAT_MS;
      state.nextId = 0;
    } else {
      state.startedAt = Date.now();
      state.endsAt = state.startedAt + ROUND_MS;
      state.nextToss = state.startedAt + READY_MS;
    }
    setRound((r) => r + 1);
    setPlaying(true);
  };

  const stop = () => {
    const state = game.current;
    state.startedAt = null;
    state.orbs = [];
    state.items = [];
    state.hold = newHold();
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

  controls.current = { start: () => start(), stop };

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
      {mode === 'menu' ? (
        <div className="title">
          <h1>Orb Rhythm</h1>
          <p>Hold a hand on a game to play it</p>
        </div>
      ) : (
        <div className="hud">
          <div className="points">{score.points}</div>
          <div>Combo {score.combo} · Best {score.bestCombo}</div>
          {mode === 'boxing' ? (
            <div>Hits {score.hits} · Misses {score.misses}</div>
          ) : (
            <>
              <div>Sliced {score.hits} · Lost {score.misses}</div>
              <div>Time {secondsLeft}</div>
            </>
          )}
        </div>
      )}
      {phone && <div className="delay">{delay}</div>}
      {mode === 'menu' && (
        <>
          {GAMES.map((choice, i) => (
            <button key={choice.mode} data-hold autoFocus={i === 0} className={`card ${i === 0 ? 'left' : 'right'}`} onClick={() => start(choice.mode)}>
              {choice.icon}
              <span className="name">{choice.name}</span>
              <span className="about">{choice.about}</span>
            </button>
          ))}
        </>
      )}
      {mode !== 'menu' && !playing && (
        <>
          <button key="again" data-hold autoFocus className="card left" onClick={() => start()}>
            <span className="name">{finished ? 'Play again' : 'Start'}</span>
          </button>
          <button key="games" data-hold className="card right" onClick={() => show('menu')}>
            <span className="name">Games</span>
          </button>
          {finished && <div className="result">Time!<b>{score.points}</b>points</div>}
        </>
      )}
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
        {playing && <button autoFocus onClick={stop}>Stop</button>}
        {/* Only on the menu, and never picked by hand, so it is not pressed by mistake. */}
        {canExit && mode === 'menu' && <button className="exit" onClick={exit}>Exit</button>}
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

/** A short wet slap for a cut. */
function splash(context: AudioContext) {
  const length = context.sampleRate * 0.12;
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2;
  const noise = context.createBufferSource();
  noise.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 2400;
  const gain = context.createGain();
  gain.gain.value = 0.35;
  noise.connect(filter).connect(gain).connect(context.destination);
  noise.start();
}

/** A low buzz for cutting a burnt one. */
function buzz(context: AudioContext) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = 'sawtooth';
  oscillator.frequency.value = 110;
  gain.gain.setValueAtTime(0.25, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.3);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.3);
}
