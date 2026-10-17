import type { LegendListRef } from "@legendapp/list/react-native";
import type { RefObject } from "react";
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import type { FollowViewport, RowSpan } from "@/components/posts/replyFollowPosition";
import type { ConversationEvent } from "@/components/posts/TimelineRow";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "react-native-reanimated";
import { replyFollowPosition } from "@/components/posts/replyFollowPosition";

export const READER_SETTLE_MS = 150;
export const CONVERSATION_ROW_ESTIMATE = 120;

export interface ConversationViewportOptions {
  listRef: RefObject<LegendListRef | null>;
  events: readonly ConversationEvent[];
  headerHeight: number;
  bottomClearance: number;
  bottomInset: number;
  firstItemOffset: number;
}

interface ViewportWatch {
  watchKey: string | undefined;
  onWatchVisible: () => void;
  onReaderInput: () => void;
  onReaderSettle: () => void;
}

interface PlacementOptions {
  estimated?: boolean;
}

const rowKey = (event: ConversationEvent) => event.replyId ?? event.id;

export const useConversationViewport = (
  {
    listRef,
    events,
    headerHeight,
    bottomClearance,
    bottomInset,
    firstItemOffset,
  }: ConversationViewportOptions,
  { watchKey, onWatchVisible, onReaderInput, onReaderSettle }: ViewportWatch,
) => {
  const reduceMotion = useReducedMotion();
  const [windowHeight, setWindowHeight] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  const offset = useRef(-headerHeight);
  const reader = useRef({ dragging: false, momentum: false });
  const settleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(settleTimer.current), []);

  const settleLater = () => {
    clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(onReaderSettle, READER_SETTLE_MS);
  };

  const measure = (): FollowViewport | undefined => {
    if (windowHeight === 0 || contentHeight === 0) return undefined;
    return {
      bottom: offset.current + windowHeight - bottomClearance,
      maxOffset: Math.max(-headerHeight, contentHeight - windowHeight + bottomInset),
      minOffset: -headerHeight,
      offset: offset.current,
      top: offset.current + headerHeight,
    };
  };

  const indexOf = (key: string | undefined) =>
    key === undefined ? -1 : events.findIndex((event) => rowKey(event) === key);

  const spanOf = (key: string | undefined, estimated: boolean): RowSpan | undefined => {
    const index = indexOf(key);
    const state = index === -1 ? undefined : listRef.current?.getState();
    const position = state?.positionAtIndex(index);
    const measured = state?.sizeAtIndex(index);
    const height = measured ?? (estimated ? CONVERSATION_ROW_ESTIMATE : undefined);
    if (position === undefined || height === undefined) return undefined;
    const start = position + firstItemOffset;
    return { start, end: start + height };
  };

  const placement = (key: string | undefined, { estimated = false }: PlacementOptions = {}) =>
    replyFollowPosition({ viewport: measure(), span: spanOf(key, estimated) });

  return {
    hasRow: (key: string) => indexOf(key) !== -1,
    layoutKey: `${windowHeight}:${contentHeight}:${bottomClearance}`,
    measure,
    placement,
    scrollTo: (target: number) => {
      if (target < 0 && offset.current <= 0) return;
      const reachable = Math.max(0, target);
      if (Math.abs(reachable - offset.current) < 1) return;
      void listRef.current?.scrollToOffset({ animated: !reduceMotion, offset: reachable });
    },
    listProps: {
      onContentSizeChange: (_width: number, height: number) => setContentHeight(height),
      onLayout: (event: LayoutChangeEvent) => setWindowHeight(event.nativeEvent.layout.height),
      onMomentumScrollBegin: () => {
        reader.current.momentum = true;
      },
      onMomentumScrollEnd: () => {
        if (!reader.current.momentum) return;
        reader.current.momentum = false;
        settleLater();
      },
      onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        offset.current = event.nativeEvent.contentOffset.y;
        if (watchKey !== undefined && placement(watchKey)?.visible) onWatchVisible();
        if (reader.current.dragging || reader.current.momentum) settleLater();
      },
      onScrollBeginDrag: () => {
        reader.current = { dragging: true, momentum: false };
        clearTimeout(settleTimer.current);
        onReaderInput();
      },
      onScrollEndDrag: () => {
        reader.current.dragging = false;
        settleLater();
      },
    },
  };
};
