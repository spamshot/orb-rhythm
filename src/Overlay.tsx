/** Skeleton, wrists and target drawn with plain views, so no native drawing library is needed. */

import { StyleSheet, View } from 'react-native';

import { BONES, toPoint, wristPoints, type Point, type Size } from './game';

type Props = { landmarks: number[]; target: Point | null; size: Size; radius: number };

export function Overlay({ landmarks, target, size, radius }: Props) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {BONES.map(([a, b]) => {
        const from = toPoint(landmarks, a, size);
        const to = toPoint(landmarks, b, size);
        return from && to ? <Bone key={`${a}-${b}`} from={from} to={to} /> : null;
      })}
      {wristPoints(landmarks, size).map((w, i) => (
        <View key={i} style={[circle(w, 10), styles.wrist]} />
      ))}
      {target && <View style={[circle(target, radius), styles.target]} />}
    </View>
  );
}

/** A thin view centred between two points and rotated to join them. */
function Bone({ from, to }: { from: Point; to: Point }) {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  return (
    <View
      style={[
        styles.bone,
        {
          width: length,
          left: (from.x + to.x - length) / 2,
          top: (from.y + to.y - 4) / 2,
          transform: [{ rotate: `${Math.atan2(to.y - from.y, to.x - from.x)}rad` }],
        },
      ]}
    />
  );
}

function circle(center: Point, radius: number) {
  return {
    position: 'absolute' as const,
    left: center.x - radius,
    top: center.y - radius,
    width: radius * 2,
    height: radius * 2,
    borderRadius: radius,
  };
}

const styles = StyleSheet.create({
  bone: { position: 'absolute', height: 4, backgroundColor: '#4ade80' },
  wrist: { backgroundColor: '#facc15' },
  target: { backgroundColor: 'rgba(236,72,153,0.55)', borderColor: '#fff', borderWidth: 3 },
});
