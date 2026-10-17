import type { ReactNode } from "react";
import type { LayoutChangeEvent } from "react-native";
import { useEffect, useMemo, useState } from "react";
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { ARRIVAL_EASE } from "@/components/chat/model/chatArrival";

const PRESENCE_EASE = Easing.bezier(...ARRIVAL_EASE);
const ARRIVE_MS = 240;
const LEAVE_MS = 180;
const REDUCED_MS = 160;
const RESIZE_MS = 200;
const RISE_PX = 8;
const FROM_SCALE = 0.97;
const FADE_FROM = 0.4;

const CLIP = { overflow: "hidden" } as const;
const CONTENT = { bottom: 0, left: 0, position: "absolute", right: 0 } as const;
const BOTTOM_ORIGIN = { transformOrigin: "bottom" };

export type PresenceVariant = "content" | "glass";

export interface PresenceProps<T> {
  readonly value: T | null;
  readonly children: (value: T) => ReactNode;
  readonly variant?: PresenceVariant;
}

export const Presence = <T,>({ value, children, variant = "content" }: PresenceProps<T>) => {
  const reduceMotion = useReducedMotion();
  const [held, setHeld] = useState(value);
  const [clipped, setClipped] = useState(value === null);
  const contentHeight = useSharedValue(0);
  const progress = useSharedValue(value === null ? 0 : 1);
  const open = value !== null;
  const glass = variant === "glass";

  if (value !== null && value !== held) setHeld(value);

  useEffect(() => {
    const duration = open ? ARRIVE_MS : LEAVE_MS;

    progress.set(
      withTiming(
        open ? 1 : 0,
        { duration: reduceMotion ? REDUCED_MS : duration, easing: PRESENCE_EASE },
        (finished) => {
          if (finished && !open) scheduleOnRN(setHeld, null);
        },
      ),
    );
  }, [open, progress, reduceMotion]);

  const clipStyle = useAnimatedStyle(() => {
    const amount = reduceMotion ? Math.ceil(progress.get()) : progress.get();

    return { height: Math.ceil(contentHeight.get() * amount) };
  });

  const contentStyle = useAnimatedStyle(() => {
    const amount = progress.get();

    if (glass) {
      return {
        transform: [{ translateY: reduceMotion ? 0 : (1 - amount) * contentHeight.get() }],
      };
    }

    return {
      opacity: interpolate(amount, [reduceMotion ? 0 : FADE_FROM, 1], [0, 1], Extrapolation.CLAMP),
      transform: [
        { translateY: reduceMotion ? 0 : (1 - amount) * RISE_PX },
        { scale: reduceMotion ? 1 : FROM_SCALE + (1 - FROM_SCALE) * amount },
      ],
    };
  });

  const measure = (event: LayoutChangeEvent) => {
    const next = Math.ceil(event.nativeEvent.layout.height);
    const settled = reduceMotion || contentHeight.get() === 0;

    contentHeight.set(
      settled ? next : withTiming(next, { duration: RESIZE_MS, easing: PRESENCE_EASE }),
    );
    if (!clipped) setClipped(true);
  };

  const shown = value ?? held;
  const content = useMemo(() => (shown === null ? null : children(shown)), [children, shown]);

  if (shown === null) return null;

  return (
    <Animated.View
      pointerEvents={open ? "box-none" : "none"}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? "auto" : "no-hide-descendants"}
      style={clipped ? [CLIP, clipStyle] : CLIP}
    >
      <Animated.View
        onLayout={measure}
        style={[clipped ? CONTENT : null, BOTTOM_ORIGIN, contentStyle]}
      >
        {content}
      </Animated.View>
    </Animated.View>
  );
};
