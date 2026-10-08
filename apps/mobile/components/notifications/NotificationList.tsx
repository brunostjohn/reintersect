import type {
  InboxEntry,
  NotificationCounts,
  NotificationFilter,
} from "@/components/notifications/types";
import { useQuery } from "@reintersect/database/zero/react";
import { cn, Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { useEffect, useRef } from "react";
import { View } from "react-native";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { InboxEmpty, InboxListHeader } from "@/components/notifications/InboxStates";
import { buildInboxEntries } from "@/components/notifications/inboxEntries";
import { NotificationItem } from "@/components/notifications/NotificationItem";
import { useNotificationActions } from "@/components/notifications/notificationActions";
import { useGrowPagination } from "@/hooks/useGrowPagination";
import { useRestingScrollTop } from "@/hooks/useRestingScrollTop";

const PAGE_SIZE = 30;
const LOAD_MORE_THRESHOLD = 2;

const EVIDENCE_COUNT: Record<NotificationFilter, keyof NotificationCounts> = {
  archived: "archived",
  none: "unread",
  unread: "unread",
};

interface DayHeaderProps {
  label: string;
  first: boolean;
}

const DayHeader = ({ label, first }: DayHeaderProps) => (
  <View className={cn("flex-row items-center gap-2 px-4 pb-1", first ? "pt-2" : "pt-6")}>
    <Text
      accessibilityRole="header"
      className="font-semibold text-footnote text-muted-foreground uppercase tracking-wide"
    >
      {label}
    </Text>
    <View className="h-px flex-1 bg-border" />
  </View>
);

export interface NotificationListProps {
  filter: NotificationFilter;
  counts: NotificationCounts;
  now: number;
  onShowAll: () => void;
}

export const NotificationList = ({ filter, counts, now, onShowAll }: NotificationListProps) => {
  const actions = useNotificationActions();
  const isArchived = filter === "archived";
  const [leading, leadingDetails] = useQuery(queries.notifications.touchingMyWork({ isArchived }));
  const { details, exhausted, growing, offline, requestMore, rows } = useGrowPagination({
    pageSize: PAGE_SIZE,
    query: (limit) =>
      queries.notifications.paginated({
        dir: "backward",
        isArchived,
        isRead: filter !== "unread",
        limit,
        start: null,
      }),
  });

  const status =
    details?.type === "error" || details?.type === "complete" ? details.type : "loading";
  const entries =
    status === "error"
      ? []
      : buildInboxEntries({ exhausted, leading: leading ?? [], now, rows: rows ?? [] });

  const restingScroll = useRestingScrollTop();
  const listRef = useRef<FlashListRef<InboxEntry>>(null);

  const shownFilter = useRef(filter);

  useEffect(() => {
    if (shownFilter.current === filter) return;
    shownFilter.current = filter;
    restingScroll.scrollToTop((offset) =>
      listRef.current?.scrollToOffset({ animated: false, offset }),
    );
  }, [filter, restingScroll]);

  const retry = () => {
    if (details?.type === "error") details.retry();
    if (leadingDetails.type === "error") leadingDetails.retry();
  };

  return (
    <FlashList
      ref={listRef}
      testID="inboxScreen"
      data={entries}
      extraData={now}
      contentInsetAdjustmentBehavior="automatic"
      scrollEventThrottle={16}
      scrollToOverflowEnabled
      onScroll={restingScroll.onScroll}
      onScrollBeginDrag={restingScroll.onScrollBeginDrag}
      contentContainerStyle={{ paddingBottom: 24 }}
      keyExtractor={(entry) => entry.key}
      getItemType={(entry) => entry.kind}
      renderItem={({ item }) =>
        item.kind === "day" ? (
          <DayHeader label={item.label} first={item.first} />
        ) : (
          <NotificationItem notification={item.notification} actions={actions} now={now} />
        )
      }
      ListHeaderComponent={
        entries.length > 0 ? (
          <InboxListHeader filter={filter} offline={offline} onShowAll={onShowAll} />
        ) : null
      }
      ListEmptyComponent={
        <InboxEmpty
          status={status}
          filter={filter}
          offline={offline}
          contentExpected={counts[EVIDENCE_COUNT[filter]] > 0}
          onRetry={retry}
          onShowAll={onShowAll}
        />
      }
      ListFooterComponent={growing && entries.length > 0 ? <ListFooterSpinner /> : null}
      onEndReached={requestMore}
      onEndReachedThreshold={LOAD_MORE_THRESHOLD}
    />
  );
};
