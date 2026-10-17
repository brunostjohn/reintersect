import type { LayoutAnimationConfig } from "react-native";
import { useIsFocused } from "expo-router";
import { useState } from "react";
import { LayoutAnimation } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { PRESENCE_FAST_MS, PRESENCE_SLOW_MS } from "@/components/native/presenceTiming";

const FADE: NonNullable<LayoutAnimationConfig["create"]> = {
  type: LayoutAnimation.Types.easeInEaseOut,
  property: LayoutAnimation.Properties.opacity,
};

const LIST_CHANGE: LayoutAnimationConfig = {
  duration: PRESENCE_SLOW_MS,
  create: FADE,
  update: { type: LayoutAnimation.Types.easeInEaseOut },
  delete: FADE,
};

const REDUCED_LIST_CHANGE: LayoutAnimationConfig = {
  duration: PRESENCE_FAST_MS,
  create: FADE,
  delete: FADE,
};

export const animateListChange = (reduceMotion: boolean) =>
  LayoutAnimation.configureNext(reduceMotion ? REDUCED_LIST_CHANGE : LIST_CHANGE);

export const useListChangeAnimation = (signature: string, enabled: boolean) => {
  const reduceMotion = useReducedMotion();
  const focused = useIsFocused();
  const [shown, setShown] = useState(signature);

  if (shown === signature) return;

  setShown(signature);
  if (enabled && focused) animateListChange(reduceMotion);
};
