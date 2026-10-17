import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { DM_MOVE_MESSAGES_MAX } from "@reintersect/zero/mutations";
import { View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassSurface } from "@/components/GlassButton";
import { presenceSlideIn, presenceSlideOut } from "@/components/native/presenceMotion";
import { ScrollEdgeEffect } from "@/modules/scroll-edge-effect";

const BAR_RADIUS = 24;
const BAR_HEIGHT = 52;
const TOP_GAP = 8;
const BOTTOM_GAP = 8;

export interface MoveSelectionBarProps {
  readonly count: number;
  readonly capped: boolean;
  readonly onCancel: () => void;
  readonly onMove: () => void;
  readonly onHeightChange?: (height: number) => void;
}

export const MoveSelectionBar = ({
  count,
  capped,
  onCancel,
  onMove,
  onHeightChange,
}: MoveSelectionBarProps) => {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const bottomGap = Math.max(BOTTOM_GAP, insets.bottom);
  const travel = TOP_GAP + BAR_HEIGHT + bottomGap;
  const hint = capped
    ? m.dm_extras_move_bar_limit({ max: DM_MOVE_MESSAGES_MAX })
    : m.dm_extras_move_bar_hint();

  return (
    <Animated.View
      entering={presenceSlideIn(reduceMotion, travel)}
      exiting={presenceSlideOut(reduceMotion, travel)}
      pointerEvents="box-none"
      className="absolute inset-x-0 bottom-0"
    >
      <ScrollEdgeEffect edge="bottom" floating pointerEvents="box-none">
        <View
          accessibilityRole="toolbar"
          accessibilityLabel={m.dm_extras_move_bar_label()}
          accessibilityHint={hint}
          onLayout={(event) => onHeightChange?.(Math.ceil(event.nativeEvent.layout.height))}
          className="px-4 pt-2"
          style={{ paddingBottom: bottomGap }}
          testID="dmMoveBar"
        >
          <GlassSurface
            radius={BAR_RADIUS}
            className="min-h-[52px] flex-row items-center gap-2 px-2 py-1.5"
          >
            <Button
              variant="ghost"
              size="sm"
              onPress={onCancel}
              className="px-3.5"
              testID="dmMoveBarCancel"
            >
              <Text className="text-muted-foreground">{m.common_actions_cancel()}</Text>
            </Button>
            <Button size="sm" onPress={onMove} className="ml-auto px-4" testID="dmMoveBarNext">
              <Text className="tabular-nums">{m.dm_extras_move_bar_action({ count })}</Text>
            </Button>
          </GlassSurface>
        </View>
      </ScrollEdgeEffect>
    </Animated.View>
  );
};
