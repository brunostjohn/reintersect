import type { RefObject } from "react";
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { useEffect, useRef } from "react";
import { Keyboard, type ScrollView } from "react-native";
import { useSettledHeaderHeight } from "@/hooks/useSettledHeaderHeight";

const SETTLE_TOLERANCE = 1;

export const useSheetKeyboardSettle = (scrollRef: RefObject<ScrollView | null>) => {
  const headerHeight = useSettledHeaderHeight();
  const metrics = useRef({ content: 0, layout: 0, offset: 0 });

  useEffect(() => {
    const subscription = Keyboard.addListener("keyboardDidHide", () => {
      const { content, layout, offset } = metrics.current;
      const settled = Math.max(content - layout, -headerHeight);
      if (offset > settled + SETTLE_TOLERANCE) {
        scrollRef.current?.scrollTo({ animated: true, y: settled });
      }
    });
    return () => subscription.remove();
  }, [headerHeight, scrollRef]);

  return {
    onContentSizeChange: (_width: number, height: number) => {
      metrics.current.content = height;
    },
    onLayout: (event: LayoutChangeEvent) => {
      metrics.current.layout = event.nativeEvent.layout.height;
    },
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      metrics.current.offset = event.nativeEvent.contentOffset.y;
    },
  };
};
