import type { ActivityTab } from "./types";
import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { CircleCheck } from "lucide-react-native";
import { View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { Icon } from "@/components/native/Icon";
import { PRESENCE_FAST_MS, presenceFadeIn } from "@/components/native/presenceMotion";

export interface ActivityAllDoneProps {
  tab: ActivityTab;
  worthKnowing: number;
  onShowWorthKnowing: () => void;
}

export const ActivityAllDone = ({
  tab,
  worthKnowing,
  onShowWorthKnowing,
}: ActivityAllDoneProps) => {
  const reduceMotion = useReducedMotion();

  return (
    <Animated.View
      entering={presenceFadeIn(reduceMotion)}
      testID="activityAllDone"
      accessibilityRole="summary"
      className="items-center justify-center gap-1 px-6 py-16"
    >
      <View className="mb-2">
        <Icon icon={CircleCheck} size={20} tone="secondary" />
      </View>
      {tab === "needsYou" ? (
        <>
          <Text className="text-center font-medium text-foreground text-sm">
            {m.activity_all_done_title()}
          </Text>
          <Text className="max-w-xs text-center text-[13px] text-muted-foreground">
            {worthKnowing > 0
              ? m.activity_all_done_body({ count: worthKnowing })
              : m.activity_nothing_needs_you()}
          </Text>
          <View className="mt-3 h-9 justify-center">
            {worthKnowing > 0 ? (
              <Animated.View entering={presenceFadeIn(reduceMotion, PRESENCE_FAST_MS)}>
                <Button
                  testID="activityShowWorthKnowing"
                  variant="outline"
                  size="sm"
                  onPress={onShowWorthKnowing}
                >
                  <Text className="text-[13px]">{m.activity_all_done_action()}</Text>
                </Button>
              </Animated.View>
            ) : null}
          </View>
        </>
      ) : (
        <Text className="text-center font-medium text-foreground text-sm">
          {m.activity_worth_knowing_empty()}
        </Text>
      )}
    </Animated.View>
  );
};
