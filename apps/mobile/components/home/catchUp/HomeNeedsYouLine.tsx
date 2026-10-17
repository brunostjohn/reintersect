import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { ArrowRight } from "lucide-react-native";
import { Pressable } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { activityNeedsYouPrefetchJob } from "@/components/activity/activityTabPrefetch";
import { Icon } from "@/components/native/Icon";
import { useChangedSinceMount } from "@/hooks/useChangedSinceMount";
import { haptics } from "@/lib/haptics";
import { usePrefetchIntent } from "@/lib/prefetch/usePrefetch";
import { NEEDS_YOU_HREF, useOpenHomeHref } from "./homeNavigation";
import { homeSettle } from "./homeSettle";

export interface HomeNeedsYouLineProps {
  count: number;
}

export const HomeNeedsYouLine = ({ count }: HomeNeedsYouLineProps) => {
  const openHref = useOpenHomeHref();
  const intent = usePrefetchIntent();
  const reduceMotion = useReducedMotion();
  const changed = useChangedSinceMount(count);

  if (count === 0) {
    return (
      <Text testID="homeNeedsYou" className="min-h-9 px-2 py-2 text-[13px] text-muted-foreground">
        {m.activity_nothing_needs_you()}
      </Text>
    );
  }

  return (
    <Pressable
      testID="homeNeedsYou"
      accessibilityRole="link"
      accessibilityLabel={m.activity_needs_you_count({ count })}
      accessibilityHint={m.home_needs_you_open()}
      onPress={() => {
        haptics.select();
        openHref(NEEDS_YOU_HREF);
      }}
      onPressIn={() => intent(activityNeedsYouPrefetchJob())}
      className="min-h-9 flex-row items-center gap-2.5 self-start rounded-lg px-2 active:bg-muted/40"
    >
      <Animated.View key={count} entering={changed ? homeSettle(reduceMotion) : undefined}>
        <Text className="font-medium text-[13px] text-foreground tabular-nums">
          {m.activity_needs_you_count({ count })}
        </Text>
      </Animated.View>
      <Icon icon={ArrowRight} size={14} tone="secondary" />
    </Pressable>
  );
};
