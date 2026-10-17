import type { SharedValue } from "react-native-reanimated";
import { StyleSheet } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { TAB_CAPSULE_INSET, TAB_ROW_INSET } from "@/components/tabBar/tabSlotGeometry";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { hslWithAlpha } from "@/lib/theme";

const CAPSULE_ALPHA = { dark: 0.12, light: 0.08 };
const CAPSULE_INSET_Y = 6;
const HIDDEN_SCALE = 0.9;

const styles = StyleSheet.create({
  capsule: {
    borderRadius: 999,
    bottom: CAPSULE_INSET_Y,
    left: TAB_ROW_INSET + TAB_CAPSULE_INSET,
    position: "absolute",
    top: CAPSULE_INSET_Y,
  },
});

export interface TabSelectionCapsuleProps {
  readonly position: SharedValue<number>;
  readonly presence: SharedValue<number>;
  readonly slotWidth: number;
}

export const TabSelectionCapsule = ({
  position,
  presence,
  slotWidth,
}: TabSelectionCapsuleProps) => {
  const theme = useTheme();
  const scheme = useResolvedScheme();
  const motionStyle = useAnimatedStyle(() => ({
    opacity: presence.value,
    transform: [
      { translateX: position.value * slotWidth },
      { scale: HIDDEN_SCALE + (1 - HIDDEN_SCALE) * presence.value },
    ],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.capsule,
        {
          backgroundColor: hslWithAlpha(theme.foreground, CAPSULE_ALPHA[scheme]),
          width: Math.max(slotWidth - TAB_CAPSULE_INSET * 2, 0),
        },
        motionStyle,
      ]}
    />
  );
};
