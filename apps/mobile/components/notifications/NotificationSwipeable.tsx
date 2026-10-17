import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import type { ColorValue } from "react-native";
import { useLayoutEffect, useRef } from "react";
import { Animated, StyleSheet, View } from "react-native";
import Swipeable from "react-native-gesture-handler/Swipeable";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";

const TRIGGER_DISTANCE = 96;
const ICON_SIZE = 22;
const ICON_BOX = 44;
const ICON_FADE_START = 12;
const ICON_FADE_END = 36;
const ON_FILL = "#ffffff";

export interface SwipeAction {
  icon: LucideIcon;
  color: ColorValue;
  onTrigger: () => void;
}

interface SwipePanelProps {
  action: SwipeAction;
  edge: "leading" | "trailing";
  dragX: Animated.AnimatedInterpolation<number>;
}

const panelMotion = (dragX: Animated.AnimatedInterpolation<number>) => ({
  iconOpacity: dragX.interpolate({
    extrapolate: "clamp",
    inputRange: [-ICON_FADE_END, -ICON_FADE_START, ICON_FADE_START, ICON_FADE_END],
    outputRange: [1, 0, 0, 1],
  }),
  translateX: dragX.interpolate({
    inputRange: [-TRIGGER_DISTANCE - 1, -TRIGGER_DISTANCE, TRIGGER_DISTANCE, TRIGGER_DISTANCE + 1],
    outputRange: [
      -TRIGGER_DISTANCE / 2 - 1,
      -TRIGGER_DISTANCE / 2,
      TRIGGER_DISTANCE / 2,
      TRIGGER_DISTANCE / 2 + 1,
    ],
  }),
});

const styles = StyleSheet.create({
  icon: {
    alignItems: "center",
    bottom: 0,
    justifyContent: "center",
    position: "absolute",
    top: 0,
    width: ICON_BOX,
  },
  leading: { left: -ICON_BOX / 2 },
  trailing: { right: -ICON_BOX / 2 },
});

const SwipePanel = ({ action, edge, dragX }: SwipePanelProps) => {
  const motion = panelMotion(dragX);

  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      className="flex-1"
      style={{ backgroundColor: action.color }}
    >
      <Animated.View
        style={[
          styles.icon,
          edge === "leading" ? styles.leading : styles.trailing,
          { opacity: motion.iconOpacity, transform: [{ translateX: motion.translateX }] },
        ]}
      >
        <Icon icon={action.icon} size={ICON_SIZE} color={ON_FILL} />
      </Animated.View>
    </View>
  );
};

export interface NotificationSwipeableProps {
  rowKey: string;
  leading: SwipeAction | undefined;
  trailing: SwipeAction | undefined;
  onDragChange: (dragging: boolean) => void;
  children: ReactNode;
}

export const NotificationSwipeable = ({
  rowKey,
  leading,
  trailing,
  onDragChange,
  children,
}: NotificationSwipeableProps) => {
  const theme = useTheme();
  const swipeableRef = useRef<Swipeable>(null);
  const shownRow = useRef(rowKey);
  const moved = useRef(false);

  useLayoutEffect(() => {
    if (shownRow.current === rowKey) return;

    shownRow.current = rowKey;
    if (!moved.current) return;

    moved.current = false;
    swipeableRef.current?.reset();
    onDragChange(false);
  }, [rowKey, onDragChange]);

  const startDrag = () => {
    moved.current = true;
    onDragChange(true);
  };

  return (
    <Swipeable
      ref={swipeableRef}
      friction={1}
      leftThreshold={TRIGGER_DISTANCE}
      rightThreshold={TRIGGER_DISTANCE}
      renderLeftActions={
        leading === undefined
          ? undefined
          : (_progress, dragX) => <SwipePanel action={leading} edge="leading" dragX={dragX} />
      }
      renderRightActions={
        trailing === undefined
          ? undefined
          : (_progress, dragX) => <SwipePanel action={trailing} edge="trailing" dragX={dragX} />
      }
      onSwipeableWillOpen={(direction) => {
        haptics.tap();
        (direction === "left" ? leading : trailing)?.onTrigger();
      }}
      onSwipeableOpen={() => swipeableRef.current?.close()}
      onSwipeableOpenStartDrag={startDrag}
      onSwipeableCloseStartDrag={startDrag}
      onSwipeableClose={() => {
        moved.current = false;
        onDragChange(false);
      }}
      childrenContainerStyle={{ backgroundColor: theme.background }}
    >
      {children}
    </Swipeable>
  );
};
