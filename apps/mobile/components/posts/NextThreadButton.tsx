import type { LegendListRef, ViewToken } from "@legendapp/list/react-native";
import type { RefObject } from "react";
import type { SharedValue } from "react-native-reanimated";
import type { ConversationEvent } from "@/components/posts/TimelineRow";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { ChevronDown } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable } from "react-native";
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { Icon } from "@/components/native/Icon";
import { MaterialGlass } from "@/components/native/MaterialGlass";
import { SCROLL_EDGE_CLEARANCE } from "@/components/native/scrollEdge";
import { useRevealStage } from "@/components/native/useRevealStage";
import { haptics } from "@/lib/haptics";

const BUTTON_RADIUS = 20;
const GATE_MS = 150;
const REST_SCALE = 0.9;
const REST_DROP_PX = 8;

export interface NextThreadOptions {
  listRef: RefObject<LegendListRef | null>;
  events: readonly ConversationEvent[];
  headerHeight: number;
  exhausted: boolean;
}

const isThreadStart = (event: ConversationEvent) =>
  event.kind === "reply" && event.reply != null && event.reply.repliesToId == null;

export const useNextThread = ({ listRef, events, headerHeight, exhausted }: NextThreadOptions) => {
  const centerIndex = useRef(-1);
  const [lastVisibleIndex, setLastVisibleIndex] = useState(-1);
  const atEnd = exhausted && events.length > 0 && lastVisibleIndex >= events.length - 1;

  const track = ({ viewableItems }: { viewableItems: ViewToken<ConversationEvent>[] }) => {
    const indexes = viewableItems.flatMap(({ index }) => (index == null ? [] : [index]));
    centerIndex.current = indexes[Math.floor(indexes.length / 2)] ?? -1;
    setLastVisibleIndex(Math.max(-1, ...indexes));
  };

  const jump = () => {
    const list = listRef.current;
    if (!list) return;
    const next = events.findIndex(
      (event, index) => index > centerIndex.current && isThreadStart(event),
    );
    if (next === -1) {
      void list.scrollToEnd({ animated: true });
      return;
    }
    void list.scrollToIndex({
      animated: true,
      index: next,
      viewOffset: headerHeight + SCROLL_EDGE_CLEARANCE,
      viewPosition: 0,
    });
  };

  return { available: events.length > 0 && !atEnd, jump, track };
};

export interface NextThreadButtonProps {
  readonly progress: SharedValue<number>;
  readonly enabled: boolean;
  readonly onPress: () => void;
}

export const NextThreadButton = ({ progress, enabled, onPress }: NextThreadButtonProps) => {
  const reduceMotion = useReducedMotion();
  const gate = useSharedValue(enabled ? 1 : 0);
  const shown = useDerivedValue(() => progress.get() * gate.get());
  const { materialized, interactive } = useRevealStage(shown);
  const frameStyle = useAnimatedStyle(() => {
    const hidden = reduceMotion ? 0 : 1 - shown.get();

    return {
      transform: [{ translateY: hidden * REST_DROP_PX }, { scale: 1 - hidden * (1 - REST_SCALE) }],
    };
  });
  const iconStyle = useAnimatedStyle(() => ({ opacity: shown.get() }));

  useEffect(() => {
    gate.set(withTiming(enabled ? 1 : 0, { duration: GATE_MS }));
  }, [enabled, gate]);

  return (
    <Animated.View
      style={frameStyle}
      pointerEvents={interactive ? "auto" : "none"}
      accessibilityElementsHidden={!interactive}
      importantForAccessibility={interactive ? "auto" : "no-hide-descendants"}
    >
      <Pressable
        testID="nextThreadButton"
        accessibilityRole="button"
        accessibilityLabel={m.circles_unread_next_thread()}
        onPress={() => {
          haptics.select();
          onPress();
        }}
        hitSlop={4}
      >
        <MaterialGlass materialized={materialized} progress={shown} radius={BUTTON_RADIUS}>
          <Animated.View className="size-10 items-center justify-center" style={iconStyle}>
            <Icon icon={ChevronDown} size={16} tone="label" />
          </Animated.View>
        </MaterialGlass>
      </Pressable>
    </Animated.View>
  );
};

export interface ViewReplyButtonProps {
  readonly onPress: (() => void) | undefined;
}

export const ViewReplyButton = ({ onPress }: ViewReplyButtonProps) => {
  const reduceMotion = useReducedMotion();
  const [lastPress, setLastPress] = useState(() => onPress);
  const shown = useSharedValue(onPress ? 1 : 0);
  const { materialized, interactive } = useRevealStage(shown);
  const frameStyle = useAnimatedStyle(() => {
    const hidden = reduceMotion ? 0 : 1 - shown.get();

    return {
      transform: [{ translateY: hidden * REST_DROP_PX }, { scale: 1 - hidden * (1 - REST_SCALE) }],
    };
  });
  const labelStyle = useAnimatedStyle(() => ({ opacity: shown.get() }));

  if (onPress && onPress !== lastPress) setLastPress(() => onPress);

  useEffect(() => {
    shown.set(withTiming(onPress ? 1 : 0, { duration: GATE_MS }));
  }, [onPress, shown]);

  return (
    <Animated.View
      style={frameStyle}
      pointerEvents={interactive ? "auto" : "none"}
      accessibilityElementsHidden={!interactive}
      importantForAccessibility={interactive ? "auto" : "no-hide-descendants"}
    >
      <MaterialGlass materialized={materialized} progress={shown} radius={BUTTON_RADIUS}>
        <Animated.View className="p-1" style={labelStyle}>
          <Pressable
            testID="viewSentReplyButton"
            accessibilityRole="button"
            accessibilityLabel={m.circles_view_reply()}
            onPress={() => {
              haptics.select();
              lastPress?.();
            }}
            hitSlop={8}
            className="h-8 items-center justify-center rounded-full px-2 active:bg-muted"
          >
            <Text className="font-medium text-caption1 text-muted-foreground">
              {m.circles_view_reply()}
            </Text>
          </Pressable>
        </Animated.View>
      </MaterialGlass>
    </Animated.View>
  );
};
