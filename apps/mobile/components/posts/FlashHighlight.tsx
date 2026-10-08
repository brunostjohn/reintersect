import type { ReactNode } from "react";
import type { LayoutChangeEvent } from "react-native";
import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";

const FLASH_IN_MS = 150;
const FLASH_HOLD_MS = 900;
const FLASH_OUT_MS = 600;

export interface FlashHighlightProps {
  flash: number;
  onLayout?: (event: LayoutChangeEvent) => void;
  children: ReactNode;
}

export const FlashHighlight = ({ flash, onLayout, children }: FlashHighlightProps) => {
  const opacity = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));

  useEffect(() => {
    if (flash === 0) return;
    opacity.value = withSequence(
      withTiming(1, { duration: FLASH_IN_MS }),
      withDelay(FLASH_HOLD_MS, withTiming(0, { duration: FLASH_OUT_MS })),
    );
  }, [flash, opacity]);

  return (
    <View onLayout={onLayout}>
      <Animated.View
        pointerEvents="none"
        className="absolute inset-x-2 -inset-y-1.5 rounded-xl bg-brand-500/15"
        style={style}
      />
      {children}
    </View>
  );
};
