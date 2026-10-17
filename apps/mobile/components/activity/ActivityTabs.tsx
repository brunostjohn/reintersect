import type { LayoutChangeEvent } from "react-native";
import type { ActivityTab } from "./types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { PRESENCE_FAST_MS, presenceFadeIn } from "@/components/native/presenceMotion";
import { formatNeedsYouBadge } from "./activityBadge";

const BADGE_CLASS = "font-medium text-muted-foreground text-sm tabular-nums";
const BADGE_SLOT = "0";

interface TabOption {
  readonly id: ActivityTab;
  readonly label: string;
  readonly count: number;
}

export interface ActivityTabsProps {
  tab: ActivityTab;
  pending: number;
  pendingSettled?: boolean;
  onShow: (tab: ActivityTab) => void;
  onLayout?: (event: LayoutChangeEvent) => void;
}

export const ActivityTabs = ({
  tab,
  pending,
  pendingSettled = true,
  onShow,
  onLayout,
}: ActivityTabsProps) => {
  const reduceMotion = useReducedMotion();
  const [firstPending] = useState(pending);
  const badgeEntering =
    pending === firstPending ? undefined : presenceFadeIn(reduceMotion, PRESENCE_FAST_MS);
  const tabs: ReadonlyArray<TabOption> = [
    { id: "needsYou", label: m.activity_tab_needs_you(), count: pending },
    { id: "worthKnowing", label: m.activity_tab_worth_knowing(), count: 0 },
  ];

  return (
    <View
      testID="activityTabs"
      accessibilityRole="tablist"
      accessibilityLabel={m.activity_title()}
      onLayout={onLayout}
      className="h-11 flex-row items-center gap-4 px-1"
    >
      {tabs.map((item) => {
        const selected = item.id === tab;
        const badge = formatNeedsYouBadge(item.count);

        return (
          <Pressable
            key={item.id}
            testID={`activityTab-${item.id}`}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={
              badge === undefined
                ? item.label
                : `${item.label}, ${m.activity_needs_you_count({ count: item.count })}`
            }
            hitSlop={8}
            onPress={() => onShow(item.id)}
            className="shrink-0 flex-row items-baseline gap-1.5"
          >
            <Text
              className={cn(
                "font-semibold text-lg leading-7 tracking-tight",
                selected ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {item.label}
            </Text>
            {badge === undefined && item.id === "needsYou" && !pendingSettled ? (
              <Text
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                className={cn(BADGE_CLASS, "opacity-0")}
              >
                {BADGE_SLOT}
              </Text>
            ) : null}
            {badge === undefined ? null : (
              <Animated.View entering={badgeEntering}>
                <Text className={BADGE_CLASS}>{badge}</Text>
              </Animated.View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
};
