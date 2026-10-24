import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { cn, Text } from "@reintersect/ui-react-native";
import { Stack } from "expo-router";
import { ChevronRight, ExternalLink, Lock } from "lucide-react-native";
import { useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { HeaderEdgeDepth } from "@/components/native/HeaderEdgeDepth";
import { Icon } from "@/components/native/Icon";
import { PRESENCE_FAST_MS, presenceFadeIn } from "@/components/native/presenceMotion";
import { useHeaderEdgeScroll } from "@/components/native/useHeaderEdgeScroll";
import { useTabBarInset } from "@/components/tabBar/TabBarProvider";
import { useResetScroll, useSettingsChrome } from "./useSettingsChrome";

export interface SettingsScaffoldProps {
  title: string;
  testID?: string;
  backDisabled?: boolean;
  index?: boolean;
  heading?: ReactNode;
  resetScrollOn?: string;
  searchField?: boolean;
  onEndReached?: () => void;
  children: ReactNode;
}

const END_REACHED_THRESHOLD = 600;

export const SettingsHeading = ({ title }: { title: string }) => (
  <Text accessibilityRole="header" className="px-4 pt-6 font-semibold text-2xl tracking-[-0.6px]">
    {title}
  </Text>
);

export const SettingsScaffold = ({
  title,
  testID,
  backDisabled = false,
  index = false,
  heading,
  resetScrollOn,
  searchField = false,
  onEndReached,
  children,
}: SettingsScaffoldProps) => {
  const scrollRef = useRef<ScrollView>(null);
  const edge = useHeaderEdgeScroll(scrollRef);
  const chrome = useSettingsChrome({ title, index, backDisabled, offset: edge.offset });
  const tabBarInset = { bottom: useTabBarInset() };

  useResetScroll({
    resetOn: resetScrollOn,
    headerHeight: chrome.headerHeight,
    scrollToTop: (y) => scrollRef.current?.scrollTo({ animated: false, y }),
  });

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const nearEnd =
      contentOffset.y + layoutMeasurement.height >= contentSize.height - END_REACHED_THRESHOLD;
    if (nearEnd) onEndReached?.();
  };

  return (
    <>
      <Stack.Screen options={chrome.screenOptions} />
      <ScrollView
        ref={edge.ref}
        testID={testID}
        className="flex-1 bg-background"
        contentInsetAdjustmentBehavior="automatic"
        contentInset={tabBarInset}
        scrollIndicatorInsets={tabBarInset}
        automaticallyAdjustKeyboardInsets
        scrollToOverflowEnabled
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerClassName={searchField ? "pb-28" : "pb-12"}
        onScroll={onScroll}
        scrollEventThrottle={16}
      >
        {index ? (
          <View onLayout={chrome.onHeadingLayout}>
            {heading ?? <SettingsHeading title={title} />}
          </View>
        ) : null}
        {children}
      </ScrollView>
      <HeaderEdgeDepth top={chrome.headerHeight} depth={edge.depth} />
    </>
  );
};

export const SettingsGroupLabel = ({ children }: { children: string }) => (
  <Text
    accessibilityRole="header"
    className="mx-4 mt-8 mb-3 px-1 font-semibold text-muted-foreground text-xs uppercase tracking-[0.3px]"
  >
    {children}
  </Text>
);

export const SettingsSectionLabel = ({ children }: { children: string }) => (
  <Text accessibilityRole="header" className="mx-4 mt-8 mb-3 font-medium text-[15px] leading-5">
    {children}
  </Text>
);

export const SettingsCard = ({ children }: { children: ReactNode }) => (
  <View className="mx-4 overflow-hidden rounded-xl border border-border">{children}</View>
);

export interface SettingsRowDividerProps {
  inset?: "icon" | "avatar" | "none";
}

export const SettingsRowDivider = (_props: SettingsRowDividerProps) => (
  <View className="h-px bg-border" />
);

export const SettingsBadge = ({ count }: { count: number }) => (
  <View className="rounded-md bg-secondary px-2 py-0.5">
    <Text className="font-semibold text-secondary-foreground text-xs tabular-nums">{count}</Text>
  </View>
);

export interface SettingsRowProps {
  icon?: LucideIcon;
  emoji?: string;
  label: string;
  description?: string;
  onPress: () => void;
  onPressIn?: () => void;
  testID?: string;
  badge?: number;
  detail?: string;
  locked?: boolean;
  external?: boolean;
}

const SettingsRowDetail = ({ detail }: { detail: string }) => {
  const reduceMotion = useReducedMotion();
  const [emptyAtMount] = useState(detail === "");

  return (
    <View className="min-w-8 items-end">
      {detail === "" ? null : (
        <Animated.View
          entering={emptyAtMount ? presenceFadeIn(reduceMotion, PRESENCE_FAST_MS) : undefined}
        >
          <Text className="text-[13px] text-muted-foreground tabular-nums" numberOfLines={1}>
            {detail}
          </Text>
        </Animated.View>
      )}
    </View>
  );
};

const SettingsRowTrailing = ({ badge, external }: Pick<SettingsRowProps, "badge" | "external">) => {
  if (badge !== undefined) return <SettingsBadge count={badge} />;
  if (external) return <Icon icon={ExternalLink} size={14} tone="tertiary" />;
  return <Icon icon={ChevronRight} size={16} tone="secondary" />;
};

export const SettingsRow = ({
  icon,
  emoji,
  label,
  description,
  onPress,
  onPressIn,
  testID,
  badge,
  detail,
  locked,
  external,
}: SettingsRowProps) => (
  <Pressable
    testID={testID}
    onPress={onPress}
    onPressIn={onPressIn}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityHint={description}
    className="min-h-14 flex-row items-center gap-3 px-4 active:bg-muted"
  >
    {icon ? <Icon icon={icon} size={16} tone="secondary" /> : null}
    {emoji === undefined ? null : (
      <View className="w-4 items-center">
        <Text className="text-sm">{emoji}</Text>
      </View>
    )}
    <View className={cn("min-w-0 flex-1", description ? "py-3.5" : "py-3")}>
      <Text className="font-medium text-sm" numberOfLines={1}>
        {label}
      </Text>
      {description ? (
        <Text className="mt-px text-[13px] text-muted-foreground leading-[18px]" numberOfLines={2}>
          {description}
        </Text>
      ) : null}
    </View>
    {locked ? <Icon icon={Lock} size={14} tone="secondary" /> : null}
    {detail === undefined ? null : <SettingsRowDetail detail={detail} />}
    <SettingsRowTrailing badge={badge} external={external} />
  </Pressable>
);

export const SettingsFieldLabel = ({ children }: { children: string }) => (
  <Text className="font-medium text-sm">{children}</Text>
);

export const SettingsFooter = ({ children }: { children: string }) => (
  <Text className="mx-4 mt-2 text-muted-foreground text-sm">{children}</Text>
);
