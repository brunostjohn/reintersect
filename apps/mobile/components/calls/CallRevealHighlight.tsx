import { useEffect, useState } from "react";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";

const HIGHLIGHT_HOLD_MS = 1200;
const HIGHLIGHT_FADE_MS = 600;

export const CallRevealHighlight = () => {
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(1);
  const [visible, setVisible] = useState(true);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  useEffect(() => {
    if (reduceMotion) {
      const timeout = setTimeout(() => setVisible(false), HIGHLIGHT_HOLD_MS + HIGHLIGHT_FADE_MS);
      return () => clearTimeout(timeout);
    }
    opacity.value = withDelay(HIGHLIGHT_HOLD_MS, withTiming(0, { duration: HIGHLIGHT_FADE_MS }));
  }, [reduceMotion, opacity]);

  if (!visible) return null;

  return (
    <Animated.View
      testID="callRevealHighlight"
      pointerEvents="none"
      className="absolute inset-0 rounded-lg bg-brand-600/10 dark:bg-brand-300/15"
      style={reduceMotion ? undefined : fadeStyle}
    />
  );
};
