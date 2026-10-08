import type { ReactNode } from "react";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardHeight } from "@/hooks/useKeyboardHeight";

const SHEET_CONTENT_GAP = 8;

export interface SheetKeyboardPaddingProps {
  children: ReactNode;
}

export const SheetKeyboardPadding = ({ children }: SheetKeyboardPaddingProps) => {
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();

  const style = useAnimatedStyle(() => ({
    paddingBottom: Math.max(keyboardHeight.value, insets.bottom) + SHEET_CONTENT_GAP,
  }));

  return <Animated.View style={[{ flex: 1 }, style]}>{children}</Animated.View>;
};
