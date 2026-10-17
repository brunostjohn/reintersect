import type { SharedValue } from "react-native-reanimated";
import { Reply } from "lucide-react-native";
import { StyleSheet } from "react-native";
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useDerivedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";
import { replySwipeArmed, replySwipeProgress } from "./replySwipe";

const CHIP_SIZE = 32;
const GLYPH_SIZE = 18;
const GLYPH_STROKE = 2.25;
const FADE_RANGE = [12, 36];
const VISIBLE_RANGE = [0, 1];
const SLIDE_PX = 28;
const ARMED_SCALE = 1.1;
const ARMED_SCALE_SPRING = { duration: 300, dampingRatio: 1 };
const ARMED_FADE = {
  duration: 150,
  easing: Easing.bezier(0.2, 0, 0, 1),
  reduceMotion: ReduceMotion.Never,
};

const styles = StyleSheet.create({
  chip: { borderRadius: CHIP_SIZE / 2, height: CHIP_SIZE, width: CHIP_SIZE },
});

export interface ReplySwipeRevealProps {
  readonly translation: SharedValue<number>;
}

export const ReplySwipeReveal = ({ translation }: ReplySwipeRevealProps) => {
  const theme = useTheme();
  const armed = useDerivedValue(() => replySwipeArmed(-translation.get()));
  const armedMix = useDerivedValue(() => withTiming(armed.get() ? 1 : 0, ARMED_FADE));

  const revealStyle = useAnimatedStyle(() => {
    const offset = -translation.get();
    const progress = replySwipeProgress(offset);

    return {
      opacity: interpolate(offset, FADE_RANGE, VISIBLE_RANGE, Extrapolation.CLAMP),
      transform: [{ translateX: (1 - progress) * SLIDE_PX }],
    };
  });
  const chipStyle = useAnimatedStyle(() => ({
    transform: [{ scale: withSpring(armed.get() ? ARMED_SCALE : 1, ARMED_SCALE_SPRING) }],
  }));
  const armedStyle = useAnimatedStyle(() => ({ opacity: armedMix.get() }));
  const restStyle = useAnimatedStyle(() => ({ opacity: 1 - armedMix.get() }));

  return (
    <Animated.View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      className="absolute inset-y-0 right-3 justify-center"
      style={revealStyle}
    >
      <Animated.View
        className="items-center justify-center overflow-hidden bg-muted"
        style={[styles.chip, chipStyle]}
      >
        <Animated.View
          style={[StyleSheet.absoluteFill, { backgroundColor: theme.swipeAction }, armedStyle]}
        />
        <Animated.View className="absolute inset-0 items-center justify-center" style={restStyle}>
          <Icon icon={Reply} size={GLYPH_SIZE} strokeWidth={GLYPH_STROKE} tone="secondary" />
        </Animated.View>
        <Animated.View className="absolute inset-0 items-center justify-center" style={armedStyle}>
          <Icon
            icon={Reply}
            size={GLYPH_SIZE}
            strokeWidth={GLYPH_STROKE}
            color={theme.swipeActionForeground}
          />
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
};
