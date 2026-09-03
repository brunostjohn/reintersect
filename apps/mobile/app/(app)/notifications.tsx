import type { QueryResultType } from "@reintersect/database/zero";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Bell, type LucideIcon, MessageCircle, MessageCircleReply } from "lucide-react-native";
import { memo } from "react";
import { useColorScheme, View } from "react-native";
import { type RenderItemProps, ZeroList } from "@/components/zero";

const workflowIdToIconMap = {
  "new-circle-post": MessageCircle,
  "new-post-activity": MessageCircleReply,
  "new-post-reply": MessageCircleReply,
  "new-post-subreply": MessageCircleReply,
} as Record<string, LucideIcon>;

const NotificationItem = memo(
  ({ item }: RenderItemProps<NonNullable<QueryResultType<typeof queries.notifications.byId>>>) => {
    const Icon = workflowIdToIconMap[(item.data as Record<string, string>)?.workflow];
    const colorScheme = useColorScheme();
    const iconColor = colorScheme === "dark" ? "white" : "black";

    return (
      <View className="flex-row items-center gap-3 px-3 py-3">
        <View className="size-10 min-h-10 min-w-10 items-center justify-center rounded-full bg-muted">
          {Icon ? <Icon size={20} color={iconColor} /> : <Bell size={20} color={iconColor} />}
        </View>
        <View className="min-w-0 flex-1 flex-col">
          <View className="flex-row items-center">
            <Text className="text-md flex-1 flex-wrap font-semibold leading-4" numberOfLines={2}>
              {item.subject}
            </Text>
          </View>
          <Text className="flex-1 flex-wrap text-xs text-muted-foreground" numberOfLines={2}>
            {item.body}
          </Text>
        </View>
      </View>
    );
  },
  (
    { item: prevItem, nextItem: prevNextItem, previousItem: prevPrevItem },
    { item: nextItem, nextItem: nextNextItem, previousItem: nextPrevItem },
  ) =>
    prevItem.id === nextItem.id &&
    prevNextItem?.id === nextNextItem?.id &&
    prevPrevItem?.id === nextPrevItem?.id,
);

export default function Notifications() {
  return (
    <ZeroList
      useSafeAreaInsets={true}
      getSingleQuery={(id) => queries.notifications.byId({ id })}
      toStartRow={(notification) => notification}
      getPageQuery={(limit, start, dir) => queries.notifications.paginated({ dir, limit, start })}
      getRowKey={(notification) => notification.id}
      renderItem={(data) => <NotificationItem {...data} />}
    />
  );
}
