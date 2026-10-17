import { Text } from "@reintersect/ui-react-native";
import { useEffect } from "react";
import Animated, {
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

export interface PulsingTextProps {
  children: string;
  className?: string;
}

export const PulsingText = ({ children, className }: PulsingTextProps) => {
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) return;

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
  }, [opacity, reduceMotion]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  return (
    <Animated.View style={style}>
      <Text numberOfLines={1} className={className}>
        {children}
      </Text>
    </Animated.View>
  );
};
