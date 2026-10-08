import type {
  ActiveNotificationFilter,
  NotificationFilter,
} from "@/components/notifications/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { CircleCheckBig, ListFilter } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { EmptyState } from "@/components/EmptyState";
import { ListError } from "@/components/ListError";
import { Icon } from "@/components/native/Icon";
import { NotificationSkeleton } from "@/components/notifications/NotificationSkeleton";
import { OfflineBanner, OfflineState } from "@/components/OfflineState";

type InboxLoadStatus = "loading" | "complete" | "error";

const FILTERED_EMPTY: Record<ActiveNotificationFilter, () => string> = {
  archived: m.mobile_notifications_empty_archived_title,
  unread: m.mobile_notifications_empty_unread_title,
};

const FILTER_NOTICE: Record<ActiveNotificationFilter, () => string> = {
  archived: m.mobile_notifications_showing_archived,
  unread: m.mobile_notifications_showing_unread,
};

export interface InboxEmptyProps {
  status: InboxLoadStatus;
  filter: NotificationFilter;
  offline: boolean;
  contentExpected: boolean;
  onRetry: () => void;
  onShowAll: () => void;
}

export const InboxEmpty = ({
  status,
  filter,
  offline,
  contentExpected,
  onRetry,
  onShowAll,
}: InboxEmptyProps) => {
  if (status === "error") {
    return (
      <ListError
        message={m.mobile_home_notifications_load_failed()}
        action={{ label: m.common_actions_retry(), onPress: onRetry }}
      />
    );
  }

  if (status === "loading" && offline) return <OfflineState />;
  if (status === "loading") return contentExpected ? <NotificationSkeleton /> : null;

  if (filter === "none") {
    return (
      <EmptyState
        testID="inboxEmptyState"
        icon={CircleCheckBig}
        message={m.mobile_notifications_empty_title()}
        detail={m.mobile_notifications_empty_detail()}
      />
    );
  }

  return (
    <EmptyState
      testID="inboxFilteredEmptyState"
      icon={CircleCheckBig}
      message={FILTERED_EMPTY[filter]()}
      action={{ label: m.mobile_notifications_show_all(), onPress: onShowAll }}
    />
  );
};

interface FilterNoticeProps {
  filter: ActiveNotificationFilter;
  onShowAll: () => void;
}

const FilterNotice = ({ filter, onShowAll }: FilterNoticeProps) => (
  <View testID="inboxFilterNotice" className="min-h-11 flex-row items-center gap-2 px-4">
    <Icon icon={ListFilter} size={16} />
    <Text className="flex-1 text-muted-foreground text-subhead">{FILTER_NOTICE[filter]()}</Text>
    <Pressable
      accessibilityRole="button"
      onPress={onShowAll}
      hitSlop={8}
      className="min-h-11 justify-center active:opacity-50"
    >
      <Text className="font-semibold text-foreground text-subhead">
        {m.mobile_notifications_show_all()}
      </Text>
    </Pressable>
  </View>
);

export interface InboxListHeaderProps {
  filter: NotificationFilter;
  offline: boolean;
  onShowAll: () => void;
}

export const InboxListHeader = ({ filter, offline, onShowAll }: InboxListHeaderProps) => (
  <>
    {offline ? <OfflineBanner /> : null}
    {filter === "none" ? null : <FilterNotice filter={filter} onShowAll={onShowAll} />}
  </>
);
