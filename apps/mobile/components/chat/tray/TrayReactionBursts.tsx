import type { Burst } from "./useReactionBursts";
import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { MomentEmoji } from "./MomentEmoji";

const RISE_PX = 150;
const POP_MS = 420;
const POP_FROM = 0.55;
const STILL_MS = 900;
const EXPIRY_GRACE_MS = 300;
const BURSTS_BOTTOM = 110;
const BURSTS_RIGHT = 12;
const BURSTS_WIDTH = 40;
const POP_EASING = Easing.bezier(0.34, 1.45, 0.64, 1);
const SWAY_EASING = Easing.inOut(Easing.ease);

interface BurstGlyphProps {
  burst: Burst;
  onDone: (key: string) => void;
}

const BurstGlyph = ({ burst, onDone }: BurstGlyphProps) => {
  const reduceMotion = useReducedMotion();
  const rise = useSharedValue(0);
  const sway = useSharedValue(-1);
  const pop = useSharedValue(POP_FROM);
  const { key } = burst;

  useEffect(() => {
    const lifetime = burst.delayMs + (reduceMotion ? STILL_MS : burst.durationMs);
    const timer = setTimeout(() => onDone(key), lifetime + EXPIRY_GRACE_MS);

    rise.value = withDelay(
      burst.delayMs,
      withTiming(1, {
        duration: reduceMotion ? STILL_MS : burst.durationMs,
        easing: Easing.linear,
      }),
    );
    if (!reduceMotion) {
      sway.value = withDelay(
        Math.max(0, burst.delayMs - burst.phaseMs),
        withRepeat(
          withTiming(1, { duration: burst.durationMs / 3, easing: SWAY_EASING }),
          -1,
          true,
        ),
      );
      pop.value = withDelay(burst.delayMs, withTiming(1, { duration: POP_MS, easing: POP_EASING }));
    }

    return () => clearTimeout(timer);
  }, [burst, key, onDone, pop, reduceMotion, rise, sway]);

  const style = useAnimatedStyle(() => ({
    opacity: reduceMotion
      ? interpolate(rise.value, [0, 0.2, 1], [0, 1, 0])
      : interpolate(rise.value, [0, 0.1, 0.72, 1], [0, 1, 1, 0]),
    transform: [
      { translateX: burst.startXPx + (reduceMotion ? 0 : sway.value * burst.amplitudePx) },
      { translateY: reduceMotion ? 0 : -RISE_PX * rise.value },
      { scale: pop.value },
      { rotate: `${burst.tiltDeg}deg` },
    ],
  }));

  return (
    <Animated.View className="absolute right-0 bottom-0" style={style}>
      <MomentEmoji emoji={burst.emoji} size={burst.sizePx} />
    </Animated.View>
  );
};

export interface TrayReactionBurstsProps {
  bursts: ReadonlyArray<Burst>;
  onDone: (key: string) => void;
}

export const TrayReactionBursts = ({ bursts, onDone }: TrayReactionBurstsProps) =>
  bursts.length === 0 ? null : (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="absolute"
      style={{ bottom: BURSTS_BOTTOM, height: 0, right: BURSTS_RIGHT, width: BURSTS_WIDTH }}
    >
      {bursts.map((burst) => (
        <BurstGlyph key={burst.key} burst={burst} onDone={onDone} />
      ))}
    </View>
  );
