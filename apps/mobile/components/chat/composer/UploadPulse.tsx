import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

const PULSE_MS = 700;
const PULSE_LOW = 0.35;

export const UploadPulse = () => {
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
    <View className="absolute inset-x-0 bottom-0 h-0.5 bg-border/70" pointerEvents="none">
      <Animated.View className="h-full w-full bg-primary/50" style={style} />
    </View>
  );
};
