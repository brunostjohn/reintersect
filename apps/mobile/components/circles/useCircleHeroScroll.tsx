import type { NativeScrollEvent, NativeSyntheticEvent, ScrollViewProps } from "react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { Animated } from "react-native";
import { HERO_TITLE_SCROLL_THRESHOLD } from "@/components/circles/CircleHero";

type ScrollListener = ScrollViewProps["onScroll"];

const HERO_SCROLL_EVENT_THROTTLE = 16;

const createHeroScrollView = (scrollY: Animated.Value) => {
  const HeroScrollView = ({ onScroll, ...props }: ScrollViewProps) => {
    const listener = useRef<ScrollListener>(onScroll);
    const handler = useMemo(
      () =>
        Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          listener: (event: NativeSyntheticEvent<NativeScrollEvent>) => listener.current?.(event),
          useNativeDriver: true,
        }),
      [],
    );

    useEffect(() => {
      listener.current = onScroll;
    }, [onScroll]);

    return (
      <Animated.ScrollView
        {...props}
        scrollEventThrottle={HERO_SCROLL_EVENT_THROTTLE}
        onScroll={handler}
      />
    );
  };

  return HeroScrollView;
};

export const useCircleHeroScroll = () => {
  const [pastHero, setPastHero] = useState(false);
  const scrollY = useRef(new Animated.Value(0)).current;
  const ScrollComponent = useMemo(() => createHeroScrollView(scrollY), [scrollY]);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = event.nativeEvent.contentOffset.y > HERO_TITLE_SCROLL_THRESHOLD;
    if (next !== pastHero) setPastHero(next);
  };

  return { onScroll, pastHero, ScrollComponent, scrollY };
};
