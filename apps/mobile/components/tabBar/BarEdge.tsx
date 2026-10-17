import { StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBarEdgeAccessory, useBarEdgeHidden } from "@/components/tabBar/TabBarProvider";
import {
  TAB_BAR_ACCESSORY_GAP,
  TAB_BAR_ACCESSORY_HEIGHT,
  TAB_BAR_HEIGHT,
  tabBarBottomOffset,
} from "@/lib/tabBar/geometry";
import { ScrollEdgeEffect } from "@/modules/scroll-edge-effect";

const HIDDEN_OFFSET = 400;

const styles = StyleSheet.create({
  edge: { left: 0, position: "absolute", right: 0 },
  hidden: { transform: [{ translateY: HIDDEN_OFFSET }] },
});

export const BarEdge = () => {
  const { bottom: safeBottom } = useSafeAreaInsets();
  const accessory = useBarEdgeAccessory();
  const hidden = useBarEdgeHidden();
  const height =
    TAB_BAR_HEIGHT + (accessory ? TAB_BAR_ACCESSORY_HEIGHT + TAB_BAR_ACCESSORY_GAP : 0);

  return (
    <ScrollEdgeEffect
      edge="bottom"
      floating
      pointerEvents="none"
      style={[
        styles.edge,
        { bottom: tabBarBottomOffset(safeBottom), height },
        hidden && styles.hidden,
      ]}
    />
  );
};
