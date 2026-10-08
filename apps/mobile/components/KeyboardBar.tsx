import type { ReactNode } from "react";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardHeight } from "@/hooks/useKeyboardHeight";

export interface KeyboardBarProps {
  children: ReactNode;
}

export const KeyboardBar = ({ children }: KeyboardBarProps) => {
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();

  const bottomInset = Math.max(insets.bottom, 8);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: -Math.max(0, keyboardHeight.value + 8 - bottomInset) }],
  }));

  return (
    <Animated.View
      style={[{ bottom: 0, left: 0, position: "absolute", right: 0 }, style]}
      pointerEvents="box-none"
    >
      {children}
    </Animated.View>
  );
};
