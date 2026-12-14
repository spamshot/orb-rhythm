import { useKeepAwake } from 'expo-keep-awake';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { PermissionsAndroid, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { PoseCamera, type Lens, type PoseEvent } from './modules/pose-camera';
import { estimateDistance, isInside, LM, nextTarget, toPoint, type Point, type Size } from './src/game';
import { Overlay } from './src/Overlay';
import { useTvLink } from './src/tvLink';
import { hasPunched, MIN_SPEED, newArm, PUNCH_SPOTS, readArm, SIDES, track } from './src/punch';

type Frame = { landmarks: number[]; target: Point | null };

const LENS_NAMES: Record<Lens, string> = { front: 'front', frontWide: 'front wide', backWide: 'back ultrawide' };

export default function App() {
  // Deactivating fails harmlessly if Android has already closed the activity.
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });

  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [frame, setFrame] = useState<Frame>({ landmarks: [], target: null });
  const [stats, setStats] = useState({ fps: 0, inferenceMs: 0 });
  const [score, setScore] = useState({ hits: 0, lastMs: 0 });
  const [error, setError] = useState('');
  const [feet, setFeet] = useState<number | null>(null);
  const distance = useRef<number | null>(null);
  const [punchMode, setPunchMode] = useState(true);
  const [address, setAddress] = useState(process.env.EXPO_PUBLIC_TV_HOST ?? 'localhost');
  const [host, setHost] = useState<string | null>(null);
  const tv = useTvLink(host);
  const [lens, setLens] = useState<Lens>('front');
  const [lenses, setLenses] = useState<Lens[]>(['front']);
  const [armReadings, setArmReadings] = useState({ left: 0, right: 0 });
  const arms = useRef({ left: newArm(), right: newArm() });

  const target = useRef<Point | null>(null);
  const previous = useRef<Point | null>(null);
  const shownAt = useRef(0);
  const counter = useRef({ frames: 0, since: Date.now() });

  const askForCamera = async () => {
    const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA);
    setAllowed(result === PermissionsAndroid.RESULTS.GRANTED);
  };

  useEffect(() => {
    askForCamera();
  }, []);

  const radius = size.width * 0.09;

  const onPose = ({ nativeEvent }: { nativeEvent: PoseEvent }) => {
    const { landmarks, depths, focal, inferenceMs, capturedAt, emittedAt } = nativeEvent;
    if (nativeEvent.lenses.length !== lenses.length) setLenses(nativeEvent.lenses);
    const now = Date.now();

    const elapsed = now - counter.current.since;
    counter.current.frames += 1;
    if (elapsed >= 1000) {
      setStats({ fps: Math.round((counter.current.frames * 1000) / elapsed), inferenceMs });
      counter.current = { frames: 0, since: now };
    }

    // With the TV connected the phone only tracks and sends: redrawing this screen would slow that down.
    const onTv = tv.status === 'connected';

    // Smoothed so the reading does not jitter from frame to frame.
    const meters = estimateDistance(landmarks, size, focal);
    distance.current =
      meters === null ? null : distance.current === null ? meters : distance.current * 0.8 + meters * 0.2;
    if (!onTv) setFeet(distance.current === null ? null : distance.current * 3.281);

    const readings = { left: 0, right: 0 };
    for (const side of SIDES) {
      const value = readArm(landmarks, depths, size, side);
      readings[side] = value?.extend ?? 0;
      arms.current[side] = track(arms.current[side], value, now);
    }
    if (!onTv) setArmReadings(readings);

    tv.send(
      landmarks,
      size,
      {
        t: capturedAt,
        punched: { left: hasPunched(arms.current.left, now), right: hasPunched(arms.current.right, now) },
        speed: { left: arms.current.left.speed, right: arms.current.right.speed },
        punchMode,
        poseMs: inferenceMs,
        cameraMs: Math.max(0, emittedAt - inferenceMs - capturedAt),
        bridgeMs: Math.max(0, now - emittedAt),
      },
      lens === 'backWide',
      depths,
    );
    // With a TV connected, the orbs and the score live there.
    if (host) {
      target.current = null;
      // Clear the skeleton once, then leave the screen alone.
      setFrame((f) => (onTv ? (f.landmarks.length === 0 ? f : { landmarks: [], target: null }) : { landmarks, target: null }));
      return;
    }

    const current = target.current;
    // In punch mode the wrist must be in the circle and have just been thrust forward.
    const hitBy = current && SIDES.find((side) => {
      const wrist = toPoint(landmarks, side === 'left' ? LM.leftWrist : LM.rightWrist, size);
      return wrist && isInside(wrist, current, radius) && (!punchMode || (hasPunched(arms.current[side], now) && arms.current[side].speed >= MIN_SPEED));
    });
    if (current && hitBy) {
      arms.current[hitBy] = newArm();
      // Read the ref now: the state updater runs later, after shownAt has been reset.
      const lastMs = now - shownAt.current;
      setScore((s) => ({ hits: s.hits + 1, lastMs }));
      previous.current = current;
      target.current = null;
    }
    if (!target.current) {
      target.current = nextTarget(
        landmarks, size, radius, previous.current, Math.random, punchMode ? PUNCH_SPOTS : undefined,
      );
      shownAt.current = now;
    }
    setFrame({ landmarks, target: target.current });
  };

  if (allowed === false) {
    return (
      <View style={[styles.screen, styles.center]}>
        <Text style={styles.text}>The game needs the camera to see your moves.</Text>
        <Pressable style={styles.button} onPress={askForCamera}>
          <Text style={styles.text}>Allow camera</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.screen} onLayout={(e) => setSize(e.nativeEvent.layout)}>
      <StatusBar hidden />
      {allowed && (
        <PoseCamera
          style={StyleSheet.absoluteFill}
          lens={lens}
          onPose={onPose}
          onCameraError={(e) => setError(e.nativeEvent.message)}
        />
      )}
      <Overlay landmarks={frame.landmarks} target={frame.target} size={size} radius={radius} />
      <View style={styles.hud}>
        <Text style={styles.score}>{score.hits}</Text>
        <Text style={styles.text}>
          {stats.fps} fps · {stats.inferenceMs} ms pose · last hit {score.lastMs} ms
        </Text>
        <Text style={styles.text}>
          {feet === null ? 'Distance: hips not in view' : `About ${feet.toFixed(1)} ft away`}
        </Text>
        {punchMode && (
          <Text style={styles.text}>
            arm L {armReadings.left.toFixed(1)} · R {armReadings.right.toFixed(1)}
          </Text>
        )}
        <Pressable
          style={styles.button}
          onPress={() => {
            setPunchMode((on) => !on);
            target.current = null;
          }}>
          <Text style={styles.text}>{punchMode ? 'Mode: punch' : 'Mode: touch'}</Text>
        </Pressable>
        {lenses.length > 1 && (
          <Pressable
            style={styles.button}
            onPress={() => {
              setLens(lenses[(lenses.indexOf(lens) + 1) % lenses.length]);
              target.current = null;
              distance.current = null;
            }}>
            <Text style={styles.text}>Camera: {LENS_NAMES[lens]}</Text>
          </Pressable>
        )}
        <View style={styles.row}>
          {!host && (
            <TextInput
              style={styles.input}
              value={address}
              onChangeText={setAddress}
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="TV address"
            />
          )}
          <Pressable style={styles.button} onPress={() => setHost(host ? null : address.trim())}>
            <Text style={styles.text}>{host ? 'Disconnect' : 'Connect to TV'}</Text>
          </Pressable>
        </View>
        {!!host && <Text style={styles.text}>TV: {tv.status}</Text>}
        {tv.status === 'connected' && (
          <Pressable style={styles.button} onPress={() => tv.setGame(!tv.playing)}>
            <Text style={styles.text}>{tv.playing ? 'Stop game' : 'Start game'}</Text>
          </Pressable>
        )}
        {!host && !frame.target && <Text style={styles.text}>Step back until your shoulders and hands are in view</Text>}
        {!!error && <Text style={styles.text}>Camera error: {error}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  hud: { position: 'absolute', top: 40, left: 0, right: 0, alignItems: 'center', gap: 6 },
  score: { color: '#fff', fontSize: 56, fontWeight: '800' },
  text: { color: '#fff', fontSize: 16, textAlign: 'center', textShadowColor: '#000', textShadowRadius: 4 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { minWidth: 160, color: '#fff', backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 8, paddingHorizontal: 12 },
  button: { backgroundColor: '#db2777', borderRadius: 8, paddingHorizontal: 20, paddingVertical: 12 },
});
