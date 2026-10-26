import type { ActivityFilter } from "./types";
import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { CircleCheck, Inbox } from "lucide-react-native";
import { View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { Icon } from "@/components/native/Icon";
import { presenceFadeIn } from "@/components/native/presenceMotion";

export interface ActivityAllDoneProps {
  filter: ActivityFilter;
  onShowAll: () => void;
}

export const ActivityAllDone = ({ filter, onShowAll }: ActivityAllDoneProps) => {
  const reduceMotion = useReducedMotion();
  const unread = filter === "unread";

  return (
    <Animated.View
      entering={presenceFadeIn(reduceMotion)}
      testID="activityAllDone"
      accessibilityRole="summary"
      className="items-center justify-center gap-1 px-6 py-16"
    >
      <View className="mb-2">
        <Icon icon={unread ? CircleCheck : Inbox} size={20} tone="secondary" />
      </View>
      {unread ? (
        <>
          <Text className="text-center font-medium text-foreground text-sm">
            {m.activity_unread_empty_title()}
          </Text>
          <Button
            testID="activityShowAll"
            variant="outline"
            size="sm"
            className="mt-3"
            onPress={onShowAll}
          >
            <Text className="text-[13px]">{m.activity_show_all()}</Text>
          </Button>
        </>
      ) : (
        <>
          <Text className="text-center font-medium text-foreground text-sm">
            {m.activity_empty_title()}
          </Text>
          <Text className="max-w-xs text-center text-[13px] text-muted-foreground">
            {m.activity_empty_body()}
          </Text>
        </>
      )}
    </Animated.View>
  );
};
