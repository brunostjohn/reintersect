import { useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { PRESENCE_EASE, PRESENCE_FAST_MS } from "@/components/native/presenceMotion";

const REVEAL_MS = 180;

export interface HomeReadyVeilProps {
  readonly ready: boolean;
}

export const HomeReadyVeil = ({ ready }: HomeReadyVeilProps) => {
  const reduceMotion = useReducedMotion();
  const [gone, setGone] = useState(ready);
  const veil = useSharedValue(1);
  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.get() }));

  useEffect(() => {
    if (!ready) return;

    veil.set(
      withTiming(
        0,
        { duration: reduceMotion ? PRESENCE_FAST_MS : REVEAL_MS, easing: PRESENCE_EASE },
        (finished) => {
          if (finished) scheduleOnRN(setGone, true);
        },
      ),
    );
  }, [ready, reduceMotion, veil]);

  if (gone) return null;

  return (
    <Animated.View
      pointerEvents="none"
      className="bg-background"
      style={[StyleSheet.absoluteFill, veilStyle]}
    />
  );
};
