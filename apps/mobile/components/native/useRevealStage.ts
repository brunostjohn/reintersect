import type { SharedValue } from "react-native-reanimated";
import { useState } from "react";
import { useAnimatedReaction } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

export const REVEAL_INTERACTIVE_AT = 0.5;

export type RevealStage = "hidden" | "revealing" | "shown";

export const revealStage = (progress: number): RevealStage => {
  "worklet";
  if (progress <= 0) return "hidden";

  return progress < REVEAL_INTERACTIVE_AT ? "revealing" : "shown";
};

export const useRevealStage = (progress: SharedValue<number>) => {
  const [stage, setStage] = useState(() => revealStage(progress.get()));

  useAnimatedReaction(
    () => revealStage(progress.get()),
    (next, previous) => {
      if (next !== previous) scheduleOnRN(setStage, next);
    },
    [progress],
  );

  return { materialized: stage !== "hidden", interactive: stage === "shown" };
};
