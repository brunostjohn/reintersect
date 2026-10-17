import type { NativeScrollEvent, NativeSyntheticEvent, ScrollView } from "react-native";
import { useRef } from "react";
import { notePrefetchScroll } from "@/lib/prefetch/scheduler";

interface ScrollToTopOptions {
  readonly animated: boolean;
}

export const useRestingScrollTop = () => {
  const scrollRef = useRef<ScrollView>(null);
  const top = useRef(0);
  const dragged = useRef(false);

  return {
    scrollRef,
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      notePrefetchScroll();
      if (dragged.current) return;
      top.current = event.nativeEvent.contentOffset.y;
    },
    onScrollBeginDrag: () => {
      dragged.current = true;
    },
    scrollToTop: ({ animated }: ScrollToTopOptions) => {
      const scrollTo = () => scrollRef.current?.scrollTo({ animated, y: top.current });

      scrollTo();
      requestAnimationFrame(scrollTo);
    },
  };
};
