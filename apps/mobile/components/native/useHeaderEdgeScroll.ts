import type { RefObject } from "react";
import type { ScrollView } from "react-native";
import { captureException } from "@sentry/react-native";
import { useCallback, useRef, useState } from "react";
import {
  useAnimatedRef,
  useDerivedValue,
  useScrollOffset,
  useSharedValue,
} from "react-native-reanimated";
import { CHAT_HEADER_BLUR_DEPTH } from "@/components/native/scrollEdge";
import { useSettledHeaderHeight } from "@/hooks/useSettledHeaderHeight";

export const useHeaderEdgeScroll = (forward?: RefObject<ScrollView | null>) => {
  const rest = -useSettledHeaderHeight();
  const scrollRef = useAnimatedRef<ScrollView>();
  const attachedNode = useRef<ScrollView | null>(null);
  const [attached, setAttached] = useState(false);
  const seed = useSharedValue(rest);
  const offset = useScrollOffset(attached ? scrollRef : null, seed);
  const depth = useDerivedValue(
    () => Math.min(Math.max((offset.get() - rest) / CHAT_HEADER_BLUR_DEPTH, 0), 1),
    [rest],
  );

  const ref = useCallback(
    (node: ScrollView | null) => {
      if (forward !== undefined) forward.current = node;
      if (node === null || node === attachedNode.current) return;

      attachedNode.current = node;
      offset.set(rest);
      try {
        scrollRef(node);
        setAttached(true);
      } catch (error) {
        captureException(error);
      }
    },
    [forward, offset, rest, scrollRef],
  );

  return { ref, depth, offset };
};
