import type { SharedValue } from "react-native-reanimated";
import type { TabBarItem } from "@/components/tabBar/types";
import type { EditorRowId } from "@/lib/tabBar/layout";
import type { TabEntryId } from "@/lib/tabBar/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { GripVertical } from "lucide-react-native";
import { useEffect } from "react";
import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Icon } from "@/components/native/Icon";
import { TabItemGlyph } from "@/components/tabBar/TabItemGlyph";
import { useTheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";
import { EDITOR_SEPARATOR, isEditorRowId, moveEditorRow } from "@/lib/tabBar/layout";

export const EDITOR_ROW_HEIGHT = 48;

const SETTLE = { mass: 1, damping: 28, stiffness: 320 };
const ORDER_JOINER = "\u0000";
const ROW_SHADOW = { shadowOffset: { height: 4, width: 0 }, shadowRadius: 12 };

const STEP_ACTIONS = [
  { label: m.sidebar_sections_move_up(), name: "up" },
  { label: m.sidebar_sections_move_down(), name: "down" },
];

export type EditorStep = "up" | "down";

interface DragState {
  readonly order: SharedValue<EditorRowId[]>;
  readonly activeId: SharedValue<EditorRowId | null>;
  readonly dragTop: SharedValue<number>;
  readonly startIndex: SharedValue<number>;
}

const useSlotStyle = (id: EditorRowId, { order, activeId, dragTop }: DragState) =>
  useAnimatedStyle(() => {
    const active = activeId.value === id;
    const slot = order.value.indexOf(id) * EDITOR_ROW_HEIGHT;

    return {
      shadowOpacity: active ? 0.14 : 0,
      top: active ? dragTop.value : withSpring(slot, SETTLE),
      zIndex: active ? 1 : 0,
    };
  });

const SeparatorRow = ({ drag }: { readonly drag: DragState }) => {
  const slotStyle = useSlotStyle(EDITOR_SEPARATOR, drag);

  return (
    <Animated.View
      className="absolute inset-x-0 justify-end bg-elevated pb-2"
      style={[{ height: EDITOR_ROW_HEIGHT }, slotStyle]}
    >
      <Text
        accessibilityRole="header"
        className="mx-4 font-semibold text-muted-foreground text-xs uppercase tracking-[0.3px]"
      >
        {m.mobile_settings_tab_bar_in_menu()}
      </Text>
    </Animated.View>
  );
};

interface EntryRowProps {
  readonly item: TabBarItem;
  readonly count: number;
  readonly drag: DragState;
  readonly onDrop: (id: TabEntryId, order: EditorRowId[], startIndex: number) => void;
  readonly onStep: (id: TabEntryId, direction: EditorStep) => void;
}

const EntryRow = ({ item, count, drag, onDrop, onStep }: EntryRowProps) => {
  const theme = useTheme();
  const { order, activeId, dragTop, startIndex } = drag;
  const { id } = item;
  const lift = haptics.press;
  const tick = haptics.select;
  const slotStyle = useSlotStyle(id, drag);

  const pan = Gesture.Pan()
    .minDistance(0)
    .onStart(() => {
      const index = order.value.indexOf(id);
      startIndex.value = index;
      dragTop.value = index * EDITOR_ROW_HEIGHT;
      activeId.value = id;
      scheduleOnRN(lift);
    })
    .onUpdate((event) => {
      const top = Math.min(
        Math.max(startIndex.value * EDITOR_ROW_HEIGHT + event.translationY, 0),
        (count - 1) * EDITOR_ROW_HEIGHT,
      );
      dragTop.value = top;
      const target = Math.round(top / EDITOR_ROW_HEIGHT);
      if (target === order.value.indexOf(id)) return;
      order.value = moveEditorRow(order.value, id, target);
      scheduleOnRN(tick);
    })
    .onFinalize(() => {
      if (activeId.value !== id) return;
      const finalIndex = order.value.indexOf(id);
      dragTop.value = withSpring(finalIndex * EDITOR_ROW_HEIGHT, SETTLE, (finished) => {
        if (finished) activeId.value = null;
      });
      scheduleOnRN(onDrop, id, [...order.value], startIndex.value);
    });

  return (
    <Animated.View
      testID={`tabBarEditorRow-${id}`}
      className="absolute inset-x-0 flex-row items-center gap-3 bg-elevated pl-4"
      style={[{ height: EDITOR_ROW_HEIGHT }, ROW_SHADOW, slotStyle]}
    >
      <View className="w-7 items-center">
        <TabItemGlyph visual={item.visual} color={theme.foreground} size="menu" />
      </View>
      <Text numberOfLines={1} className="flex-1 text-[15px] text-foreground">
        {item.label}
      </Text>
      <GestureDetector gesture={pan}>
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel={m.mobile_home_favourites_reorder({ name: item.label })}
          accessibilityActions={STEP_ACTIONS}
          onAccessibilityAction={({ nativeEvent }) =>
            onStep(id, nativeEvent.actionName === "up" ? "up" : "down")
          }
          className="h-12 w-12 items-center justify-center"
        >
          <Icon icon={GripVertical} size={18} tone="tertiary" />
        </View>
      </GestureDetector>
    </Animated.View>
  );
};

export interface TabBarEditorListProps {
  readonly order: ReadonlyArray<EditorRowId>;
  readonly itemsById: ReadonlyMap<TabEntryId, TabBarItem>;
  readonly onCommit: (id: TabEntryId, order: ReadonlyArray<EditorRowId>) => boolean;
  readonly onStep: (id: TabEntryId, direction: EditorStep) => void;
}

export const TabBarEditorList = ({ order, itemsById, onCommit, onStep }: TabBarEditorListProps) => {
  const orderKey = order.join(ORDER_JOINER);
  const shared = useSharedValue([...order]);
  const activeId = useSharedValue<EditorRowId | null>(null);
  const dragTop = useSharedValue(0);
  const startIndex = useSharedValue(0);
  const drag = { activeId, dragTop, order: shared, startIndex };

  useEffect(() => {
    shared.set(orderKey.split(ORDER_JOINER).filter(isEditorRowId));
  }, [orderKey, shared]);

  const handleDrop = (id: TabEntryId, nextOrder: EditorRowId[], from: number) => {
    if (nextOrder.indexOf(id) === from || onCommit(id, nextOrder)) return;
    haptics.warning();
    shared.set(orderKey.split(ORDER_JOINER).filter(isEditorRowId));
  };

  return (
    <View testID="tabBarEditorList" style={{ height: order.length * EDITOR_ROW_HEIGHT }}>
      {order.map((id) => {
        if (id === EDITOR_SEPARATOR) return <SeparatorRow key={id} drag={drag} />;
        const item = itemsById.get(id);
        return item ? (
          <EntryRow
            key={id}
            item={item}
            count={order.length}
            drag={drag}
            onDrop={handleDrop}
            onStep={onStep}
          />
        ) : null;
      })}
    </View>
  );
};
