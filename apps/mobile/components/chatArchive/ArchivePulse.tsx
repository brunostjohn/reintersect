import { useEffect } from "react";
import { StyleSheet, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useTheme } from "@/hooks/useTheme";

const RING_WIDTH = 2;
const BEAT_MS = 640;
const DIM = 0.45;
const HOLD_MS = 2400;
const FADE_MS = 900;

const ease = { easing: Easing.inOut(Easing.quad) };

export interface ArchivePulseProps {
  active: boolean;
  radius: number;
  inset?: ViewStyle;
}

export const ArchivePulse = ({ active, radius, inset }: ArchivePulseProps) => {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (!active) {
      opacity.value = 0;
      return;
    }
    opacity.value = reduceMotion
      ? withSequence(withTiming(1, { duration: 0 }), withDelay(HOLD_MS, withTiming(0, ease)))
      : withSequence(
          withTiming(1, { duration: BEAT_MS / 2, ...ease }),
          withTiming(DIM, { duration: BEAT_MS, ...ease }),
          withTiming(1, { duration: BEAT_MS, ...ease }),
          withTiming(DIM, { duration: BEAT_MS, ...ease }),
          withTiming(1, { duration: BEAT_MS, ...ease }),
          withTiming(0, { duration: FADE_MS, ...ease }),
        );
  }, [active, opacity, reduceMotion]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        inset,
        {
          borderColor: theme.brand,
          borderCurve: "continuous",
          borderRadius: radius,
          borderWidth: RING_WIDTH,
        },
        style,
      ]}
    />
  );
};
