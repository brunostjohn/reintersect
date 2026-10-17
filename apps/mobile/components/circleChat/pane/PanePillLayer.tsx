import type { ReactNode } from "react";
import type { SharedValue } from "react-native-reanimated";
import { View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { MaterialGlass } from "@/components/native/MaterialGlass";

export const PANE_PILL_INSET = 4;
const PANE_PILL_BODY_HEIGHT = 36;
const PANE_PILL_HEIGHT = PANE_PILL_BODY_HEIGHT + PANE_PILL_INSET * 2;
const PANE_PILL_RADIUS = PANE_PILL_HEIGHT / 2;
const STACKED = { marginTop: -PANE_PILL_HEIGHT };

export interface PanePillLayerProps {
  readonly shown: boolean;
  readonly opacity: SharedValue<number>;
  readonly stacked?: boolean;
  readonly children: ReactNode;
}

export const PanePillLayer = ({
  shown,
  opacity,
  stacked = false,
  children,
}: PanePillLayerProps) => {
  const contentStyle = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  return (
    <View
      pointerEvents={shown ? "box-none" : "none"}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? "auto" : "no-hide-descendants"}
      style={stacked ? STACKED : undefined}
    >
      <MaterialGlass materialized={shown} progress={opacity} radius={PANE_PILL_RADIUS}>
        <Animated.View style={[{ padding: PANE_PILL_INSET }, contentStyle]}>
          {children}
        </Animated.View>
      </MaterialGlass>
    </View>
  );
};
