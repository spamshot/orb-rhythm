import { requireNativeView } from 'expo';
import type { ComponentType } from 'react';
import type { ViewProps } from 'react-native';

export type Lens = 'front' | 'frontWide' | 'backWide';

export type PoseEvent = {
  /** Lenses this phone offers. */
  lenses: Lens[];
  /** 33 ML Kit landmarks as [x, y, likelihood, ...], x and y as fractions of the view. Empty if nobody is seen. */
  landmarks: number[];
  /** Estimated depth per landmark, as a fraction of view width. Smaller is closer to the camera. */
  depths: number[];
  /** Camera focal length as a fraction of view height, or 0 if unknown. */
  focal: number;
  inferenceMs: number;
  /** When the frame was taken, in ms since 1970 on the phone's clock. */
  capturedAt: number;
  /** When the native side handed over the result, same clock. */
  emittedAt: number;
};

export type PoseCameraProps = ViewProps & {
  lens?: Lens;
  onPose?: (event: { nativeEvent: PoseEvent }) => void;
  onCameraError?: (event: { nativeEvent: { message: string } }) => void;
};

export const PoseCamera: ComponentType<PoseCameraProps> = requireNativeView('PoseCamera');
