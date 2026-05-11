import type { QueryResultType } from "@reintersect/database/zero";
import { queries } from "@reintersect/backend/zero";
import { Text } from "@reintersect/ui-react-native";
import { Bell, MessageCircle, MessageCircleReply } from "lucide-react-native";
import { memo } from "react";
import { useColorScheme, View } from "react-native";
import { type RenderItemProps, ZeroList } from "@/components/zero";
import { auth } from "@/lib";

const workflowIdToIconMap = {
  "new-circle-post": MessageCircle,
  "new-post-reply": MessageCircleReply,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
} as Record<string, any>;

const NotificationItem = memo(
  ({
    item,
    index,
    previousItem,
    nextItem,
    target,
    extraData,
  }: RenderItemProps<
    QueryResultType<typeof queries.notifications.byId>,
    NonNullable<QueryResultType<typeof queries.notifications.byId>>
  >) => {
    const Icon = workflowIdToIconMap[(item.data as Record<string, string>)?.workflow];
    const colorScheme = useColorScheme();
    const iconColor = colorScheme === "dark" ? "white" : "black";

    return (
      <View className="flex-row items-center gap-3 px-3 py-3">
        <View className="size-10 min-h-10 min-w-10 items-center justify-center rounded-full bg-muted">
          {Icon ? <Icon size={20} color={iconColor} /> : <Bell size={20} color={iconColor} />}
        </View>
        <View className="flex flex-col">
          <View className="flex-row items-center">
            <Text className="text-md font-semibold flex-1 flex-wrap leading-4">{item.subject}</Text>
          </View>
          <Text className="text-xs text-muted-foreground flex-1 flex-wrap">{item.body}</Text>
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
  const { data: member } = auth.useActiveMember();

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
