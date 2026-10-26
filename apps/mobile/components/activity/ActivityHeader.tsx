import type { ActivityFilter } from "./types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable, View } from "react-native";

export interface ActivityHeaderProps {
  filter: ActivityFilter;
  onFilter: (filter: ActivityFilter) => void;
}

export const ActivityHeader = ({ filter, onFilter }: ActivityHeaderProps) => {
  const unread = filter === "unread";

  return (
    <View testID="activityHeader" className="h-11 flex-row items-center gap-3 px-1">
      <Text
        accessibilityRole="header"
        className="font-semibold text-foreground text-lg leading-7 tracking-tight"
      >
        {m.activity_title()}
      </Text>
      <Pressable
        testID="activityFilterUnread"
        accessibilityRole="button"
        accessibilityState={{ selected: unread }}
        accessibilityLabel={m.activity_filter_unread()}
        hitSlop={8}
        onPress={() => onFilter(unread ? "all" : "unread")}
        className={cn(
          "h-7 justify-center rounded-full border px-2.5",
          unread ? "border-foreground/20 bg-muted" : "border-border",
        )}
      >
        <Text
          className={cn(
            "font-medium text-xs",
            unread ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {m.activity_filter_unread()}
        </Text>
      </Pressable>
    </View>
  );
};
