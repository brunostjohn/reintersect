import type { ReactNode } from "react";
import { useEffect } from "react";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

const PULSE_MS = 1000;
const PULSE_LOW = 0.45;

interface RunningPulseProps {
  active: boolean;
  className?: string;
  children: ReactNode;
}

export const RunningPulse = ({ active, className, children }: RunningPulseProps) => {
  const opacity = useSharedValue(1);
  const reduceMotion = useReducedMotion();
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  useEffect(() => {
    cancelAnimation(opacity);
    opacity.set(1);

    if (!active || reduceMotion) return;

    const easing = Easing.inOut(Easing.quad);

    opacity.set(
      withRepeat(
        withSequence(
          withTiming(PULSE_LOW, { duration: PULSE_MS, easing }),
          withTiming(1, { duration: PULSE_MS, easing }),
        ),
        -1,
      ),
    );
  }, [active, opacity, reduceMotion]);

  return (
    <Animated.View className={className} style={style}>
      {children}
    </Animated.View>
  );
};
