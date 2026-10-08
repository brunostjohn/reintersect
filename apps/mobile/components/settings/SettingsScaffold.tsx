import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { cn, Text } from "@reintersect/ui-react-native";
import { Stack } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { ChevronRight, ExternalLink, Lock } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { useScrollEdgeTitle } from "@/hooks/useScrollEdgeTitle";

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

const SettingsHeading = ({ title }: { title: string }) => (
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
  const headerHeight = useHeaderHeight();
  const scrollRef = useRef<ScrollView>(null);
  const resetKey = useRef(resetScrollOn);
  const [headingBottom, setHeadingBottom] = useState(0);
  const [pastHeading, setPastHeading] = useState(false);
  const railTitle = useScrollEdgeTitle(title, !index || pastHeading);

  useEffect(() => {
    if (resetKey.current === resetScrollOn) return;
    resetKey.current = resetScrollOn;
    scrollRef.current?.scrollTo({ animated: false, y: -headerHeight });
  }, [resetScrollOn, headerHeight]);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const nearEnd =
      contentOffset.y + layoutMeasurement.height >= contentSize.height - END_REACHED_THRESHOLD;
    if (nearEnd) onEndReached?.();
    if (!index) return;
    const next = headingBottom > 0 && contentOffset.y + headerHeight > headingBottom;
    if (next !== pastHeading) setPastHeading(next);
  };

  const onHeadingLayout = (event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout;
    setHeadingBottom(y + height);
  };

  return (
    <>
      <Stack.Screen
        options={{
          gestureEnabled: !backDisabled,
          headerLargeTitle: false,
          ...railTitle,
        }}
      />
      <ScrollView
        ref={scrollRef}
        testID={testID}
        className="flex-1 bg-background"
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        scrollToOverflowEnabled
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerClassName={searchField ? "pb-28" : "pb-12"}
        onScroll={onScroll}
        scrollEventThrottle={16}
      >
        {index ? (
          <View onLayout={onHeadingLayout}>{heading ?? <SettingsHeading title={title} />}</View>
        ) : null}
        {children}
      </ScrollView>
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
  testID?: string;
  badge?: number;
  detail?: string;
  locked?: boolean;
  external?: boolean;
}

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
  testID,
  badge,
  detail,
  locked,
  external,
}: SettingsRowProps) => (
  <Pressable
    testID={testID}
    onPress={onPress}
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
    {detail === undefined ? null : (
      <Text className="text-[13px] text-muted-foreground tabular-nums" numberOfLines={1}>
        {detail}
      </Text>
    )}
    <SettingsRowTrailing badge={badge} external={external} />
  </Pressable>
);

export const SettingsFieldLabel = ({ children }: { children: string }) => (
  <Text className="font-medium text-sm">{children}</Text>
);

export const SettingsFooter = ({ children }: { children: string }) => (
  <Text className="mx-4 mt-2 text-muted-foreground text-sm">{children}</Text>
);
