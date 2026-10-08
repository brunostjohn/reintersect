import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { useRef } from "react";

export const useRestingScrollTop = () => {
  const top = useRef(0);
  const dragged = useRef(false);

  return {
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (dragged.current) return;
      top.current = event.nativeEvent.contentOffset.y;
    },
    onScrollBeginDrag: () => {
      dragged.current = true;
    },
    scrollToTop: (scrollTo: (offset: number) => void) => {
      scrollTo(top.current);
      requestAnimationFrame(() => scrollTo(top.current));
    },
  };
};
