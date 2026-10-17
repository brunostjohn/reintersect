import type { SharedValue } from "react-native-reanimated";
import { useLayoutEffect, useRef } from "react";
import {
  Easing,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

const SNAP_SPRING = { damping: 26, stiffness: 300, mass: 1 };
const REDUCED_SNAP = { duration: 150, easing: Easing.out(Easing.cubic) };
const PRESENCE_TIMING = { duration: 160, easing: Easing.out(Easing.cubic) };

export interface SettleCapsuleOptions {
  readonly position: SharedValue<number>;
  readonly presence: SharedValue<number>;
  readonly index: number;
  readonly reduceMotion: boolean;
}

export const settleCapsule = ({
  position,
  presence,
  index,
  reduceMotion,
}: SettleCapsuleOptions) => {
  "worklet";
  if (index >= 0 && presence.get() === 0) position.set(index);
  if (index >= 0 && presence.get() > 0) {
    position.set(reduceMotion ? withTiming(index, REDUCED_SNAP) : withSpring(index, SNAP_SPRING));
  }
  presence.set(withTiming(Number(index >= 0), PRESENCE_TIMING));
};

export interface RevealCapsuleOptions {
  readonly position: SharedValue<number>;
  readonly presence: SharedValue<number>;
  readonly at: number;
}

export const revealCapsule = ({ position, presence, at }: RevealCapsuleOptions) => {
  "worklet";
  if (presence.get() === 0) position.set(at);
  presence.set(withTiming(1, PRESENCE_TIMING));
};

export interface TabCapsuleOptions {
  readonly restIndex: number;
  readonly snap: boolean;
}

export const useTabCapsule = ({ restIndex, snap }: TabCapsuleOptions) => {
  const reduceMotion = useReducedMotion();
  const position = useSharedValue(Math.max(restIndex, 0));
  const presence = useSharedValue(Number(restIndex >= 0));
  const held = useSharedValue(false);
  const snapped = useRef(snap);

  useLayoutEffect(() => {
    const instant = snap || snapped.current;
    snapped.current = snap;
    if (held.get()) return;
    if (!instant) {
      settleCapsule({ position, presence, index: restIndex, reduceMotion });
      return;
    }
    position.set(Math.max(restIndex, 0));
    presence.set(Number(restIndex >= 0));
  }, [restIndex, snap, reduceMotion, held, position, presence]);

  return { position, presence, held };
};
