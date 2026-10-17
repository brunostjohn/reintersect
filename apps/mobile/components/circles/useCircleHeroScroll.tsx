import type { Ref } from "react";
import type {
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  ScrollViewProps,
} from "react-native";
import type { AnimatedRef } from "react-native-reanimated";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated } from "react-native";
import { useAnimatedRef, useDerivedValue, useScrollOffset } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  HERO_TITLE_LINE_HEIGHT,
  HERO_TITLE_SCROLL_THRESHOLD,
  heroTitleTop,
} from "@/components/circles/CircleHero";
import { useSettledHeaderHeight } from "@/hooks/useSettledHeaderHeight";

type ScrollListener = ScrollViewProps["onScroll"];

const HERO_SCROLL_EVENT_THROTTLE = 16;

interface HeroScrollViewProps extends ScrollViewProps {
  readonly ref?: Ref<ScrollView>;
}

interface HeroScrollViewOptions {
  readonly scrollY: Animated.Value;
  readonly nativeRef: AnimatedRef<ScrollView>;
  readonly onAttach: () => void;
}

const assignRef = (ref: Ref<ScrollView> | undefined, node: ScrollView | null) => {
  if (typeof ref === "function") ref(node);
  else if (ref) ref.current = node;
};

const createHeroScrollView = ({ scrollY, nativeRef, onAttach }: HeroScrollViewOptions) => {
  const HeroScrollView = ({ onScroll, ref, ...props }: HeroScrollViewProps) => {
    const listener = useRef<ScrollListener>(onScroll);
    const handler = useMemo(
      () =>
        Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          listener: (event: NativeSyntheticEvent<NativeScrollEvent>) => listener.current?.(event),
          useNativeDriver: true,
        }),
      [],
    );

    const attach = useCallback(
      (node: ScrollView | null) => {
        assignRef(ref, node);
        if (node === null) return;
        nativeRef(node);
        onAttach();
      },
      [ref],
    );

    useEffect(() => {
      listener.current = onScroll;
    }, [onScroll]);

    return (
      <Animated.ScrollView
        {...props}
        ref={attach}
        scrollEventThrottle={HERO_SCROLL_EVENT_THROTTLE}
        onScroll={handler}
      />
    );
  };

  return HeroScrollView;
};

export const useCircleHeroScroll = () => {
  const [pastHero, setPastHero] = useState(false);
  const [attached, setAttached] = useState(false);
  const scrollY = useRef(new Animated.Value(0)).current;
  const nativeRef = useAnimatedRef<ScrollView>();
  const offset = useScrollOffset(attached ? nativeRef : null);
  const { top } = useSafeAreaInsets();
  const headerHeight = useSettledHeaderHeight();
  const revealStart = heroTitleTop(top) - headerHeight;
  const reveal = useDerivedValue(() => {
    if (!attached) return 0;

    return Math.min(Math.max((offset.get() - revealStart) / HERO_TITLE_LINE_HEIGHT, 0), 1);
  }, [attached, revealStart]);
  const ScrollComponent = useMemo(
    () => createHeroScrollView({ scrollY, nativeRef, onAttach: () => setAttached(true) }),
    [scrollY, nativeRef],
  );

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = event.nativeEvent.contentOffset.y > HERO_TITLE_SCROLL_THRESHOLD;
    if (next !== pastHero) setPastHero(next);
  };

  return { onScroll, pastHero, reveal, ScrollComponent, scrollY };
};
