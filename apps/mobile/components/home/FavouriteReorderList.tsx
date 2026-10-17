import type { ReactNode } from "react";
import type { SharedValue } from "react-native-reanimated";
import { m } from "@reintersect/copy/messages";
import { cn } from "@reintersect/ui-react-native";
import { GripVertical } from "lucide-react-native";
import { useEffect } from "react";
import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Icon } from "@/components/native/Icon";
import { ListRow } from "@/components/native/ListRow";
import { haptics } from "@/lib/haptics";

const ROW_HEIGHT = 44;
const SETTLE = { mass: 1, damping: 28, stiffness: 320 };

export interface ReorderRow {
  readonly id: string;
  readonly title: string;
  readonly leading: ReactNode;
}

export interface ReorderMove {
  readonly id: string;
  readonly beforeId: string | null;
  readonly afterId: string | null;
}

interface DragState {
  readonly order: SharedValue<string[]>;
  readonly activeId: SharedValue<string | null>;
  readonly dragTop: SharedValue<number>;
  readonly startIndex: SharedValue<number>;
}

type StepDirection = "up" | "down";

const STEP_ACTIONS = [
  { label: m.sidebar_favourites_move_up(), name: "up" },
  { label: m.sidebar_favourites_move_down(), name: "down" },
];

export type ReorderSurface = "background" | "elevated";

interface SortableRowProps {
  readonly row: ReorderRow;
  readonly count: number;
  readonly surface: ReorderSurface;
  readonly drag: DragState;
  readonly onDrop: (id: string, order: string[], startIndex: number) => void;
  readonly onStep: (id: string, direction: StepDirection) => void;
}

const SortableRow = ({ row, count, surface, drag, onDrop, onStep }: SortableRowProps) => {
  const { order, activeId, dragTop, startIndex } = drag;
  const { id } = row;
  const lift = haptics.press;
  const tick = haptics.select;

  const pan = Gesture.Pan()
    .minDistance(0)
    .onStart(() => {
      const index = order.value.indexOf(id);
      startIndex.value = index;
      dragTop.value = index * ROW_HEIGHT;
      activeId.value = id;
      scheduleOnRN(lift);
    })
    .onUpdate((event) => {
      const top = Math.min(
        Math.max(startIndex.value * ROW_HEIGHT + event.translationY, 0),
        (count - 1) * ROW_HEIGHT,
      );
      dragTop.value = top;
      const target = Math.round(top / ROW_HEIGHT);
      const current = order.value.indexOf(id);
      if (target === current) return;
      const next = order.value.filter((entry) => entry !== id);
      next.splice(target, 0, id);
      order.value = next;
      scheduleOnRN(tick);
    })
    .onFinalize(() => {
      if (activeId.value !== id) return;
      const finalIndex = order.value.indexOf(id);
      dragTop.value = withSpring(finalIndex * ROW_HEIGHT, SETTLE, (finished) => {
        if (finished) activeId.value = null;
      });
      scheduleOnRN(onDrop, id, [...order.value], startIndex.value);
    });

  const style = useAnimatedStyle(() => {
    const active = activeId.value === id;
    const slot = order.value.indexOf(id) * ROW_HEIGHT;

    return {
      shadowOpacity: active ? 0.14 : 0,
      top: active ? dragTop.value : withSpring(slot, SETTLE),
      zIndex: active ? 1 : 0,
    };
  });

  return (
    <Animated.View
      className={cn("absolute inset-x-0", surface === "elevated" ? "bg-elevated" : "bg-background")}
      style={[
        { height: ROW_HEIGHT, shadowOffset: { height: 4, width: 0 }, shadowRadius: 12 },
        style,
      ]}
    >
      <ListRow
        title={row.title}
        leading={row.leading}
        trailing={
          <GestureDetector gesture={pan}>
            <View
              accessible
              accessibilityRole="button"
              accessibilityLabel={m.mobile_home_favourites_reorder({ name: row.title })}
              accessibilityActions={STEP_ACTIONS}
              onAccessibilityAction={({ nativeEvent }) =>
                onStep(id, nativeEvent.actionName === "up" ? "up" : "down")
              }
              className="-mr-3 h-11 w-11 items-center justify-center"
            >
              <Icon icon={GripVertical} size={18} tone="tertiary" />
            </View>
          </GestureDetector>
        }
      />
    </Animated.View>
  );
};

export interface FavouriteReorderListProps {
  readonly rows: readonly ReorderRow[];
  readonly onMove: (move: ReorderMove) => void;
  readonly onStep: (id: string, direction: StepDirection) => void;
  readonly surface?: ReorderSurface;
  readonly testID?: string;
}

export const FavouriteReorderList = ({
  rows,
  onMove,
  onStep,
  surface = "background",
  testID = "homeFavouritesReorder",
}: FavouriteReorderListProps) => {
  const ids = rows.map((row) => row.id);
  const idsKey = ids.join(",");
  const order = useSharedValue(ids);
  const activeId = useSharedValue<string | null>(null);
  const dragTop = useSharedValue(0);
  const startIndex = useSharedValue(0);

  useEffect(() => {
    order.value = idsKey === "" ? [] : idsKey.split(",");
  }, [idsKey, order]);

  const handleDrop = (id: string, nextOrder: string[], from: number) => {
    const index = nextOrder.indexOf(id);
    if (index === from) return;
    onMove({
      afterId: nextOrder[index + 1] ?? null,
      beforeId: nextOrder[index - 1] ?? null,
      id,
    });
  };

  return (
    <View testID={testID} style={{ height: rows.length * ROW_HEIGHT }}>
      {rows.map((row) => (
        <SortableRow
          key={row.id}
          row={row}
          count={rows.length}
          surface={surface}
          drag={{ activeId, dragTop, order, startIndex }}
          onDrop={handleDrop}
          onStep={onStep}
        />
      ))}
    </View>
  );
};
