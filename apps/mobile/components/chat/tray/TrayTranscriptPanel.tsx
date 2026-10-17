import type { LegendListRef, ViewToken } from "@legendapp/list/react-native";
import type { VideoCue } from "@/components/video/types";
import type { TranscriptPanelState } from "./types";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { cn, Skeleton, Text } from "@reintersect/ui-react-native";
import { Array, Option } from "effect";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { TrayTranscriptRow } from "./TrayTranscriptRow";

const MAX_HEIGHT = 320;
const MAX_WINDOW_SHARE = 0.4;
const ROW_ESTIMATE = 30;
const USER_SCROLL_HOLD_MS = 3000;
const LOADING_LINE_WIDTHS = ["w-11/12", "w-4/5", "w-2/3"];
const VISIBLE_CUES = { itemVisiblePercentThreshold: 0 };

export interface TrayTranscriptPanelProps {
  state: TranscriptPanelState;
  cues: ReadonlyArray<VideoCue>;
  activeSeq: number | null;
  onSeek: (timeMs: number) => void;
  onRetry: () => void;
  onQuote?: (cue: VideoCue) => void;
  onReply?: (cue: VideoCue) => void;
}

export const TrayTranscriptPanel = ({
  state,
  cues,
  activeSeq,
  onSeek,
  onRetry,
  onQuote,
  onReply,
}: TrayTranscriptPanelProps) => {
  const { height: windowHeight } = useWindowDimensions();
  const list = useRef<LegendListRef>(null);
  const userScrolledAt = useRef(Number.NEGATIVE_INFINITY);
  const visible = useRef<ReadonlySet<number>>(new Set());
  const [revealedSeq, setRevealedSeq] = useState<number | null>(null);
  const [contentHeight, setContentHeight] = useState<number | null>(null);
  const activeIndex = activeSeq === null ? -1 : cues.findIndex((cue) => cue.seq === activeSeq);
  const maxHeight = Math.min(MAX_HEIGHT, windowHeight * MAX_WINDOW_SHARE);
  const rowContext = useMemo(
    () => ({ activeSeq, revealedSeq, onSeek, onQuote, onReply }),
    [activeSeq, revealedSeq, onSeek, onQuote, onReply],
  );
  const trackVisible = useCallback(
    ({ viewableItems }: { viewableItems: ReadonlyArray<ViewToken<VideoCue>> }) => {
      visible.current = new Set(
        Array.filterMap(viewableItems, ({ index }) => Option.fromNullable(index)),
      );
    },
    [],
  );

  useEffect(() => {
    if (activeIndex < 0 || visible.current.has(activeIndex)) return;
    if (Date.now() - userScrolledAt.current < USER_SCROLL_HOLD_MS) return;

    void list.current
      ?.scrollToIndex({ index: activeIndex, animated: true, viewPosition: 0.5 })
      .catch(() => undefined);
  }, [activeIndex]);

  if (state === "loading") {
    return (
      <View
        accessibilityRole="progressbar"
        accessibilityLabel={m.video_transcript_loading()}
        className="gap-2.5 px-2 py-2"
      >
        {LOADING_LINE_WIDTHS.map((width) => (
          <Skeleton key={width} className={cn("h-3.5", width)} />
        ))}
      </View>
    );
  }

  if (state === "error") {
    return (
      <View className="flex-row items-center gap-2 px-2 py-1">
        <Text className="text-[13px] text-muted-foreground">
          {m.video_transcript_unavailable()}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={guardMenuPress(onRetry)}
          className="h-11 justify-center rounded-md px-2 active:bg-muted/60"
        >
          <Text className="text-[13px] text-foreground">{m.common_actions_retry()}</Text>
        </Pressable>
      </View>
    );
  }

  if (cues.length === 0) {
    return (
      <Text className="px-2 py-1.5 text-[13px] text-muted-foreground">
        {m.video_transcript_empty()}
      </Text>
    );
  }

  return (
    <View
      accessibilityLabel={m.video_transcript_label()}
      style={{ height: Math.min(maxHeight, contentHeight ?? cues.length * ROW_ESTIMATE) }}
    >
      <LegendList
        ref={list}
        data={cues}
        nestedScrollEnabled
        keyExtractor={(cue) => String(cue.seq)}
        extraData={rowContext}
        estimatedItemSize={ROW_ESTIMATE}
        recycleItems
        onContentSizeChange={(_width, height) => setContentHeight(height)}
        onScrollBeginDrag={() => {
          userScrolledAt.current = Date.now();
        }}
        onViewableItemsChanged={trackVisible}
        viewabilityConfig={VISIBLE_CUES}
        renderItem={({ item }) => (
          <TrayTranscriptRow
            cue={item}
            active={item.seq === activeSeq}
            revealed={item.seq === revealedSeq}
            onSeek={onSeek}
            onReveal={setRevealedSeq}
            onQuote={onQuote}
            onReply={onReply}
          />
        )}
      />
    </View>
  );
};
