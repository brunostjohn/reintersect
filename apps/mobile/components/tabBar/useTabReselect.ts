import { useScrollToTop } from "expo-router";
import { useEffect, useRef } from "react";

interface ScrollToTopTarget {
  scrollToTop: () => void;
}

export const useTabReselect = (scrollToTop: () => void) => {
  const target = useRef<ScrollToTopTarget>({ scrollToTop });

  useEffect(() => {
    target.current = { scrollToTop };
  });

  useScrollToTop(target);
};
