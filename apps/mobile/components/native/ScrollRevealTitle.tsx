import type { SharedValue } from "react-native-reanimated";
import { useWindowDimensions } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion } from "react-native-reanimated";
import { useRevealStage } from "@/components/native/useRevealStage";
import { useTheme } from "@/hooks/useTheme";
import { ScrollEdgeEffect } from "@/modules/scroll-edge-effect";

const TITLE_RISE_PX = 6;
const NAV_LEADING_INSET = 72;
const NAV_TRAILING_INSET = 16;
const NAV_ACTION_WIDTH = 56;

const TITLE_TEXT = { fontSize: 17, fontWeight: "600" } as const;

export interface ScrollRevealTitleProps {
  readonly title: string;
  readonly progress: SharedValue<number>;
  readonly trailingActions?: number;
}

export const ScrollRevealTitle = ({
  title,
  progress,
  trailingActions = 0,
}: ScrollRevealTitleProps) => {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const { width } = useWindowDimensions();
  const { interactive } = useRevealStage(progress);
  const sideInset = Math.max(
    NAV_LEADING_INSET,
    NAV_TRAILING_INSET + NAV_ACTION_WIDTH * trailingActions,
  );
  const revealStyle = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ translateY: reduceMotion ? 0 : (1 - progress.get()) * TITLE_RISE_PX }],
  }));

  return (
    <ScrollEdgeEffect floating pointerEvents="none">
      <Animated.Text
        numberOfLines={1}
        accessibilityRole="header"
        accessibilityElementsHidden={!interactive}
        importantForAccessibility={interactive ? "auto" : "no-hide-descendants"}
        style={[
          TITLE_TEXT,
          { color: theme.foreground, maxWidth: width - sideInset * 2 },
          revealStyle,
        ]}
      >
        {title}
      </Animated.Text>
    </ScrollEdgeEffect>
  );
};
