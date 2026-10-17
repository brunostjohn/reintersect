import type { LegendListRef } from "@legendapp/list/react-native";
import type { RefObject } from "react";
import type { LayoutChangeEvent, ScrollView } from "react-native";
import { captureException } from "@sentry/react-native";
import { useLayoutEffect, useState } from "react";
import {
  useAnimatedRef,
  useDerivedValue,
  useScrollOffset,
  useSharedValue,
} from "react-native-reanimated";
import { AT_END_PX, AWAY_MIN_PX } from "@/hooks/chat/chatViewport";
import { nativeScrollView } from "@/lib/lists/nativeScrollView";

export interface EndRevealMetrics {
  readonly distance: number;
  readonly viewportHeight: number;
}

export const endRevealProgress = ({ distance, viewportHeight }: EndRevealMetrics) => {
  "worklet";
  const shownAt = Math.max(AWAY_MIN_PX, viewportHeight / 2);

  return Math.min(Math.max((distance - AT_END_PX) / (shownAt - AT_END_PX), 0), 1);
};

export const useListEndReveal = (listRef: RefObject<LegendListRef | null>) => {
  const scrollRef = useAnimatedRef<ScrollView>();
  const [attached, setAttached] = useState(false);
  const offset = useScrollOffset(attached ? scrollRef : null);
  const contentHeight = useSharedValue(0);
  const viewportHeight = useSharedValue(0);

  useLayoutEffect(() => {
    const native = nativeScrollView(listRef.current);
    if (!native) return;

    try {
      scrollRef(native);
      setAttached(true);
    } catch (error) {
      captureException(error);
    }
  }, [listRef, scrollRef]);

  const progress = useDerivedValue(() => {
    const viewport = viewportHeight.get();
    if (!attached || viewport === 0) return 0;

    return endRevealProgress({
      distance: contentHeight.get() - viewport - offset.get(),
      viewportHeight: viewport,
    });
  }, [attached]);

  return {
    progress,
    onLayout: (event: LayoutChangeEvent) => viewportHeight.set(event.nativeEvent.layout.height),
    onContentSizeChange: (_width: number, height: number) => contentHeight.set(height),
  };
};
