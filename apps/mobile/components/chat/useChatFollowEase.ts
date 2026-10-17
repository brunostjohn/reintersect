import type { SharedValue } from "react-native-reanimated";
import { useEffect, useLayoutEffect, useState } from "react";
import { Easing, useAnimatedReaction, useSharedValue, withTiming } from "react-native-reanimated";
import { ARRIVAL_EASE } from "@/components/chat/model/chatArrival";

const FOLLOW_EASE_MS = 260;
const FOLLOW_WINDOW_MS = 1000;
const FOLLOW_EASE = { duration: FOLLOW_EASE_MS, easing: Easing.bezier(...ARRIVAL_EASE) };
const SETTLED_PX = 0.5;

interface FollowWindow {
  readonly arrival: string | null;
  readonly open: boolean;
}

interface ChatFollowEaseOptions {
  readonly offset: SharedValue<number>;
  readonly arrival: string | null;
  readonly reduceMotion: boolean;
}

export const useChatFollowEase = ({ offset, arrival, reduceMotion }: ChatFollowEaseOptions) => {
  const ease = useSharedValue(0);
  const openUntil = useSharedValue(0);
  const [follow, setFollow] = useState<FollowWindow>({ arrival: null, open: false });

  if (arrival !== null && arrival !== follow.arrival && !reduceMotion) {
    setFollow({ arrival, open: true });
  }

  useLayoutEffect(() => {
    openUntil.set(follow.open ? Date.now() + FOLLOW_WINDOW_MS : 0);
  }, [openUntil, follow]);

  useEffect(() => {
    if (!follow.open) return;

    const close = setTimeout(
      () => setFollow((current) => (current === follow ? { ...current, open: false } : current)),
      FOLLOW_WINDOW_MS,
    );

    return () => clearTimeout(close);
  }, [follow]);

  useAnimatedReaction(
    () => offset.get(),
    (now, previous) => {
      if (previous === null || Date.now() > openUntil.get()) return;

      const moved = now - previous;
      if (Math.abs(moved) < SETTLED_PX) return;

      ease.set(ease.get() + moved);
      ease.set(withTiming(0, FOLLOW_EASE));
    },
  );

  return {
    ease,
    instant: follow.open || reduceMotion,
    release: () => openUntil.set(0),
  };
};
