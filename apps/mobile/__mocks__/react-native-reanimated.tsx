import type { ComponentType, ReactNode } from "react";
import { FlatList, Image, ScrollView, Text, View } from "react-native";

class AnimationBuilder {
  duration() {
    return this;
  }

  delay() {
    return this;
  }

  easing() {
    return this;
  }

  reduceMotion() {
    return this;
  }

  springify() {
    return this;
  }

  damping() {
    return this;
  }

  withCallback() {
    return this;
  }
}

export class Keyframe extends AnimationBuilder {}

const passthrough = <T,>(value: T) => value;
const sharedValue = <T,>(initial: T) => ({
  value: initial,
  get: () => initial,
  set: () => undefined,
  modify: () => undefined,
  addListener: () => undefined,
  removeListener: () => undefined,
});

export const FadeIn = new AnimationBuilder();
export const FadeOut = new AnimationBuilder();
export const FadeInDown = new AnimationBuilder();
export const FadeOutDown = new AnimationBuilder();
export const FadeInUp = new AnimationBuilder();
export const FadeOutUp = new AnimationBuilder();
export const ZoomIn = new AnimationBuilder();
export const ZoomOut = new AnimationBuilder();
export const LinearTransition = new AnimationBuilder();

export const ReduceMotion = { System: "system", Always: "always", Never: "never" } as const;
export const Extrapolation = { CLAMP: "clamp", EXTEND: "extend", IDENTITY: "identity" } as const;
export const KeyboardState = { UNKNOWN: 0, OPENING: 1, OPEN: 2, CLOSING: 3, CLOSED: 4 } as const;
export const Easing = {
  bezier: () => passthrough,
  out: () => passthrough,
  in: () => passthrough,
  inOut: () => passthrough,
  cubic: passthrough,
  linear: passthrough,
  quad: passthrough,
  ease: passthrough,
};

export const interpolate = (
  _value: number,
  _input: ReadonlyArray<number>,
  output: ReadonlyArray<number>,
) => output[0] ?? 0;
export const withTiming = passthrough;
export const withSpring = passthrough;
export const withDelay = (_delay: number, value: unknown) => value;
export const cancelAnimation = () => undefined;
export const measure = () => null;
export const makeMutable = sharedValue;
export const useSharedValue = sharedValue;
export const useDerivedValue = <T,>(compute: () => T) => sharedValue(compute());
export const useAnimatedStyle = () => ({});
export const useAnimatedReaction = () => undefined;
export const useAnimatedRef = () => ({ current: null });
export const useScrollOffset = () => sharedValue(0);
export const useReducedMotion = () => false;
export const useAnimatedKeyboard = () => ({
  height: sharedValue(0),
  state: sharedValue(KeyboardState.CLOSED),
});

interface LayoutAnimationConfigProps {
  readonly children?: ReactNode;
}

export const LayoutAnimationConfig = ({ children }: LayoutAnimationConfigProps) => children;

const createAnimatedComponent = <P,>(component: ComponentType<P>) => component;

// biome-ignore lint/style/noDefaultExport: mirrors the module's default Animated export
export default { View, Text, ScrollView, FlatList, Image, createAnimatedComponent };
