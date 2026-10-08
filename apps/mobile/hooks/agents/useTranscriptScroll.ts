import type {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
} from "react-native";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useRef } from "react";
import { SCROLL_EDGE_CLEARANCE } from "@/components/native/scrollEdge";

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;

const PINNED_THRESHOLD = 96;
const LEADING_CHROME_COUNT = 1;

const isNearBottom = ({ nativeEvent }: ScrollEvent) =>
  nativeEvent.contentOffset.y + nativeEvent.layoutMeasurement.height >=
  nativeEvent.contentSize.height - PINNED_THRESHOLD;

interface TranscriptScrollOptions {
  anchoredToMessage: boolean;
  streaming: boolean;
}

export const useTranscriptScroll = ({ anchoredToMessage, streaming }: TranscriptScrollOptions) => {
  const ref = useRef<ScrollView>(null);
  const pinned = useRef(!anchoredToMessage);
  const userScrolling = useRef(false);
  const targetReached = useRef(false);
  const viewportHeight = useRef(0);
  const contentHeight = useRef(0);
  const headerHeight = useHeaderHeight();

  const settle = (event: ScrollEvent) => {
    userScrolling.current = false;
    pinned.current = isNearBottom(event);
  };

  const endOffset = () => Math.max(-headerHeight, contentHeight.current - viewportHeight.current);

  const followEnd = () => {
    if (!pinned.current || viewportHeight.current === 0 || contentHeight.current === 0) return;
    ref.current?.scrollTo({ y: endOffset(), animated: streaming });
  };

  const scrollProps = {
    maintainVisibleContentPosition: { minIndexForVisible: LEADING_CHROME_COUNT },
    scrollToOverflowEnabled: true,
    scrollEventThrottle: 16,
    onScroll: (event: ScrollEvent) => {
      if (userScrolling.current) pinned.current = isNearBottom(event);
    },
    onScrollBeginDrag: () => {
      userScrolling.current = true;
    },
    onScrollEndDrag: settle,
    onMomentumScrollBegin: () => {
      userScrolling.current = true;
    },
    onMomentumScrollEnd: settle,
    onScrollToTop: () => {
      pinned.current = false;
    },
    onLayout: (event: LayoutChangeEvent) => {
      viewportHeight.current = event.nativeEvent.layout.height;
      followEnd();
    },
    onContentSizeChange: (_width: number, height: number) => {
      contentHeight.current = height;
      followEnd();
    },
  };

  const scrollToTarget = (contentY: number) => {
    if (targetReached.current) return;
    targetReached.current = true;
    const below = Math.max(-headerHeight, contentY - headerHeight - SCROLL_EDGE_CLEARANCE);
    ref.current?.scrollTo({ y: Math.min(below, endOffset()), animated: true });
  };

  return { ref, scrollProps, scrollToTarget };
};
