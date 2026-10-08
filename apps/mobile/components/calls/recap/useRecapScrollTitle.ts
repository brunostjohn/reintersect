import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useState } from "react";

export const useRecapScrollTitle = () => {
  const headerHeight = useHeaderHeight();
  const [headingBottom, setHeadingBottom] = useState(0);
  const [pastHeading, setPastHeading] = useState(false);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next =
      headingBottom > 0 && event.nativeEvent.contentOffset.y + headerHeight > headingBottom;
    if (next !== pastHeading) setPastHeading(next);
  };

  const onHeadingLayout = (event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout;
    setHeadingBottom(y + height);
  };

  return { pastHeading, onScroll, onHeadingLayout, reset: () => setPastHeading(false) };
};

export type RecapScrollTitle = ReturnType<typeof useRecapScrollTitle>;
