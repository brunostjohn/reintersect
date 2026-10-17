import type { SharedValue } from "react-native-reanimated";
import { useEffect, useMemo, useRef } from "react";
import { useScrollRevealHeader } from "@/components/native/useScrollRevealHeader";
import { useHideTabBar } from "@/components/tabBar/TabBarProvider";
import { useSettledHeaderHeight } from "@/hooks/useSettledHeaderHeight";
import { useTheme } from "@/hooks/useTheme";

export interface SettingsChromeOptions {
  readonly title: string;
  readonly index: boolean;
  readonly backDisabled: boolean;
  readonly offset: SharedValue<number>;
  readonly trailingActions?: number;
}

export const useSettingsChrome = ({
  title,
  index,
  backDisabled,
  offset,
  trailingActions,
}: SettingsChromeOptions) => {
  const headerHeight = useSettledHeaderHeight();
  const reveal = useScrollRevealHeader({ title, offset, trailingActions });
  const titleColor = useTheme().foreground;
  const gestureEnabled = !backDisabled;
  const screenOptions = useMemo(
    () => ({
      gestureEnabled,
      headerLargeTitle: false,
      ...(index ? reveal.headerOptions : { title, headerTitleStyle: { color: titleColor } }),
    }),
    [gestureEnabled, index, reveal.headerOptions, title, titleColor],
  );

  useHideTabBar();

  return { headerHeight, screenOptions, onHeadingLayout: reveal.onHeadingLayout };
};

export interface ResetScrollOptions {
  readonly resetOn: string | undefined;
  readonly headerHeight: number;
  readonly scrollToTop: (offset: number) => void;
}

export const useResetScroll = ({ resetOn, headerHeight, scrollToTop }: ResetScrollOptions) => {
  const resetKey = useRef(resetOn);

  useEffect(() => {
    if (resetKey.current === resetOn) return;
    resetKey.current = resetOn;
    scrollToTop(-headerHeight);
  });
};
