import type { ReactNode } from "react";
import type { LayoutChangeEvent } from "react-native";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

const OPEN_MS = 260;
const CLOSE_MS = 200;
const REDUCED_MS = 150;
const UNBOUNDED_HEIGHT = 1_000_000;
const REVEAL_EASE = Easing.out(Easing.cubic);
const CLIP = { overflow: "hidden" } as const;

const revealMs = (open: boolean, reduceMotion: boolean) => {
  if (reduceMotion) return REDUCED_MS;

  return open ? OPEN_MS : CLOSE_MS;
};

interface ChainRevealProps {
  open: boolean;
  children: ReactNode;
}

export const ChainReveal = ({ open, children }: ChainRevealProps) => {
  const reduceMotion = useReducedMotion();
  const [present, setPresent] = useState(open);
  const shownOpen = useRef(open);
  const progress = useSharedValue(open ? 1 : 0);
  const settled = useSharedValue(open ? 1 : 0);
  const contentHeight = useSharedValue(0);

  if (open && !present) setPresent(true);

  useEffect(() => {
    if (shownOpen.current === open) return;
    shownOpen.current = open;
    settled.set(0);
    progress.set(
      withTiming(
        open ? 1 : 0,
        { duration: revealMs(open, reduceMotion), easing: REVEAL_EASE },
        (finished) => {
          if (!finished) return;
          if (open) settled.set(1);
          else scheduleOnRN(setPresent, false);
        },
      ),
    );
  }, [open, progress, settled, reduceMotion]);

  const clipStyle = useAnimatedStyle(() => {
    const amount = progress.get();
    const revealed = reduceMotion ? Math.ceil(amount) : amount;

    return {
      maxHeight: settled.get() === 1 ? UNBOUNDED_HEIGHT : contentHeight.get() * revealed,
      opacity: amount,
    };
  });

  const measure = (event: LayoutChangeEvent) => contentHeight.set(event.nativeEvent.layout.height);

  if (!present) return null;
  return (
    <Animated.View
      style={[CLIP, clipStyle]}
      pointerEvents={open ? "auto" : "none"}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? "auto" : "no-hide-descendants"}
    >
      <View onLayout={measure}>{children}</View>
    </Animated.View>
  );
};
