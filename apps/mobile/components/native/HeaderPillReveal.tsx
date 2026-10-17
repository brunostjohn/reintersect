import type { ReactNode } from "react";
import type { SharedValue } from "react-native-reanimated";
import { View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion } from "react-native-reanimated";
import { MaterialGlass } from "@/components/native/MaterialGlass";
import { useRevealStage } from "@/components/native/useRevealStage";

const PLATTER_INSET = 4;
const PLATTER_RADIUS = 22;
const CONTENT_RISE_PX = 6;

export interface HeaderPillRevealProps {
  readonly progress: SharedValue<number>;
  readonly children: ReactNode;
}

export const HeaderPillReveal = ({ progress, children }: HeaderPillRevealProps) => {
  const reduceMotion = useReducedMotion();
  const { materialized, interactive } = useRevealStage(progress);
  const contentStyle = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ translateY: reduceMotion ? 0 : (1 - progress.get()) * CONTENT_RISE_PX }],
  }));

  return (
    <View
      pointerEvents={interactive ? "box-none" : "none"}
      accessibilityElementsHidden={!interactive}
      importantForAccessibility={interactive ? "auto" : "no-hide-descendants"}
    >
      <MaterialGlass materialized={materialized} progress={progress} radius={PLATTER_RADIUS}>
        <Animated.View style={[{ padding: PLATTER_INSET }, contentStyle]}>{children}</Animated.View>
      </MaterialGlass>
    </View>
  );
};
