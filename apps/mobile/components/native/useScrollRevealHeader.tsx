import type { LayoutChangeEvent } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import { useMemo, useState } from "react";
import { ScrollRevealTitle } from "@/components/native/ScrollRevealTitle";
import { useScrollRevealProgress } from "@/components/native/useScrollRevealProgress";
import { useSettledHeaderHeight } from "@/hooks/useSettledHeaderHeight";

const TITLE_REVEAL_PX = 32;

export interface ScrollRevealHeaderOptions {
  readonly title: string;
  readonly offset: SharedValue<number>;
  readonly trailingActions?: number;
}

export const useScrollRevealHeader = ({
  title,
  offset,
  trailingActions = 0,
}: ScrollRevealHeaderOptions) => {
  const headerHeight = useSettledHeaderHeight();
  const [headingBottom, setHeadingBottom] = useState(0);
  const progress = useScrollRevealProgress({
    offset,
    start: headingBottom > 0 ? headingBottom - headerHeight - TITLE_REVEAL_PX : undefined,
    distance: TITLE_REVEAL_PX,
  });
  const headerOptions = useMemo(
    () => ({
      title,
      headerTitle: () => (
        <ScrollRevealTitle title={title} progress={progress} trailingActions={trailingActions} />
      ),
    }),
    [progress, title, trailingActions],
  );

  return {
    headerOptions,
    onHeadingLayout: (event: LayoutChangeEvent) => {
      const { y, height } = event.nativeEvent.layout;
      setHeadingBottom(y + height);
    },
  };
};
