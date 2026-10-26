import type { ActivityFilter } from "./types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { BellDot } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";

const FILTER_ICON_SIZE = 17;

export interface ActivityHeaderProps {
  filter: ActivityFilter;
  onFilter: (filter: ActivityFilter) => void;
}

export const ActivityHeader = ({ filter, onFilter }: ActivityHeaderProps) => {
  const theme = useTheme();
  const unread = filter === "unread";

  return (
    <View testID="activityHeader" className="h-11 flex-row items-center gap-2 px-1">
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
        accessibilityLabel={unread ? m.activity_show_all() : m.activity_show_unread_only()}
        hitSlop={8}
        onPress={() => onFilter(unread ? "all" : "unread")}
        className={cn(
          "size-8 items-center justify-center rounded-full",
          unread ? "border border-foreground/20 bg-foreground/10" : "active:bg-muted/60",
        )}
      >
        <Icon
          icon={BellDot}
          size={FILTER_ICON_SIZE}
          color={unread ? theme.foreground : theme.mutedForeground}
        />
      </Pressable>
    </View>
  );
};
