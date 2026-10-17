import type { ChatRowFlash, ChatRowFlashKind } from "./types";
import { useEffect } from "react";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";

const PERMALINK_HOLD_MS = 1500;
const PERMALINK_FADE_MS = 3500;
const PULSE_MS = 2400;
const SETTLE_HOLD_MS = 1560;
const SETTLE_FADE_MS = 840;

const PERMALINK_EASE = Easing.bezier(0.77, 0, 0.175, 1);
const PULSE_EASE = Easing.inOut(Easing.ease);

const PULSE_STOPS: ReadonlyArray<readonly [number, number]> = [
  [0.18, 1],
  [0.18, 0.35],
  [0.18, 1],
  [0.18, 0.35],
  [0.14, 0.7],
  [0.14, 0],
];

const FLASH_CLASS = "absolute inset-0 bg-brand-600/[0.09] dark:bg-brand-400/[0.12]";

interface FlashSequenceOptions {
  readonly kind: ChatRowFlashKind;
  readonly reducedMotion: boolean;
}

const pulse = () =>
  withSequence(
    ...PULSE_STOPS.map(([share, opacity]) =>
      withTiming(opacity, { duration: PULSE_MS * share, easing: PULSE_EASE }),
    ),
  );

const flashSequence = ({ kind, reducedMotion }: FlashSequenceOptions) => {
  if (kind === "permalink") {
    return withSequence(
      withTiming(1, { duration: 0 }),
      withDelay(
        PERMALINK_HOLD_MS,
        withTiming(0, {
          duration: reducedMotion ? 0 : PERMALINK_FADE_MS,
          easing: PERMALINK_EASE,
        }),
      ),
    );
  }
  if (reducedMotion) {
    return withSequence(
      withTiming(1, { duration: 0 }),
      withDelay(SETTLE_HOLD_MS, withTiming(0, { duration: SETTLE_FADE_MS })),
    );
  }

  return pulse();
};

export interface ChatRowFlashOverlayProps {
  flash: ChatRowFlash | null;
}

export const ChatRowFlashOverlay = ({ flash }: ChatRowFlashOverlayProps) => {
  const opacity = useSharedValue(0);
  const reducedMotion = useReducedMotion();
  const flashId = flash?.id ?? null;
  const kind = flash?.kind ?? null;
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  useEffect(() => {
    cancelAnimation(opacity);
    opacity.set(kind === null || flashId === null ? 0 : flashSequence({ kind, reducedMotion }));
  }, [flashId, kind, reducedMotion, opacity]);

  return <Animated.View pointerEvents="none" className={FLASH_CLASS} style={style} />;
};
