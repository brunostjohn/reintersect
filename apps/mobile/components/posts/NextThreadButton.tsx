import type { FlashListRef, ViewToken } from "@shopify/flash-list";
import type { RefObject } from "react";
import type { ConversationEvent } from "@/components/posts/TimelineRow";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { ChevronDown } from "lucide-react-native";
import { useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { GlassSurface } from "@/components/GlassButton";
import { Icon } from "@/components/native/Icon";
import { SCROLL_EDGE_CLEARANCE } from "@/components/native/scrollEdge";
import { haptics } from "@/lib/haptics";

const BUTTON_RADIUS = 20;

export interface NextThreadOptions {
  listRef: RefObject<FlashListRef<ConversationEvent> | null>;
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
      viewOffset: -(headerHeight + SCROLL_EDGE_CLEARANCE),
      viewPosition: 0,
    });
  };

  return { available: events.length > 0 && !atEnd, jump, track };
};

export interface NextThreadButtonProps {
  onPress: () => void;
}

export const NextThreadButton = ({ onPress }: NextThreadButtonProps) => (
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
    <GlassSurface radius={BUTTON_RADIUS}>
      <View className="size-10 items-center justify-center">
        <Icon icon={ChevronDown} size={16} tone="label" />
      </View>
    </GlassSurface>
  </Pressable>
);

export interface ViewReplyButtonProps {
  onPress: () => void;
}

export const ViewReplyButton = ({ onPress }: ViewReplyButtonProps) => (
  <GlassSurface radius={BUTTON_RADIUS}>
    <View className="p-1">
      <Pressable
        testID="viewSentReplyButton"
        accessibilityRole="button"
        accessibilityLabel={m.circles_view_reply()}
        onPress={() => {
          haptics.select();
          onPress();
        }}
        hitSlop={8}
        className="h-8 items-center justify-center rounded-full px-2 active:bg-muted"
      >
        <Text className="font-medium text-caption1 text-muted-foreground">
          {m.circles_view_reply()}
        </Text>
      </Pressable>
    </View>
  </GlassSurface>
);
