import type {
  InboxEntry,
  Notification,
  NotificationCounts,
  NotificationFilter,
} from "@/components/notifications/types";
import { LegendList } from "@legendapp/list/react-native";
import { useQuery } from "@reintersect/database/zero/react";
import { cn, Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { useEffect, useMemo, useRef } from "react";
import { View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { presenceFadeIn, presenceFadeOut } from "@/components/native/presenceMotion";
import { InboxEmpty, InboxListHeader } from "@/components/notifications/InboxStates";
import { buildInboxEntries } from "@/components/notifications/inboxEntries";
import { NotificationItem } from "@/components/notifications/NotificationItem";
import { useNotificationActions } from "@/components/notifications/notificationActions";
import { OfflineBanner } from "@/components/OfflineState";
import { useTabBarInset } from "@/components/tabBar/TabBarProvider";
import { useTabReselect } from "@/components/tabBar/useTabReselect";
import { useGrowPagination } from "@/hooks/useGrowPagination";
import { useRestingScrollTop } from "@/hooks/useRestingScrollTop";
import { useSettledHeaderHeight } from "@/hooks/useSettledHeaderHeight";
import { withListRowKey } from "@/lib/lists/listRowKey";
import { NOTIFICATIONS_INBOX_PAGE_SIZE, notificationsPage } from "@/lib/prefetch/startup/inboxJobs";

const PAGE_SIZE = NOTIFICATIONS_INBOX_PAGE_SIZE;
const LOAD_MORE_THRESHOLD = 2;
const LIST_BOTTOM_PADDING = 24;
const NOTIFICATION_ESTIMATE = 72;
const NOTIFICATIONS_MVCP = { data: true };

const DAY_HEADER_ESTIMATE = { first: 30, later: 46 };

const NO_ENTRIES: ReadonlyArray<InboxEntry> = [];

const NO_NOTIFICATIONS: ReadonlyArray<Notification> = [];

const entryKey = (entry: InboxEntry) => entry.key;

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

const dayHeaderEstimate = (first: boolean) =>
  first ? DAY_HEADER_ESTIMATE.first : DAY_HEADER_ESTIMATE.later;

const entryEstimate = (entry: InboxEntry) =>
  entry.kind === "day" ? dayHeaderEstimate(entry.first) : undefined;

export interface NotificationListProps {
  filter: NotificationFilter;
  counts: NotificationCounts;
  now: number;
  onShowAll: () => void;
}

export const NotificationList = ({ filter, counts, now, onShowAll }: NotificationListProps) => {
  const actions = useNotificationActions();
  const tabBarInset = useTabBarInset();
  const headerHeight = useSettledHeaderHeight();
  const reduceMotion = useReducedMotion();
  const isArchived = filter === "archived";
  const [leading, leadingDetails] = useQuery(queries.notifications.touchingMyWork({ isArchived }));
  const { details, exhausted, growing, offline, requestMore, rows } = useGrowPagination({
    pageSize: PAGE_SIZE,
    query: (limit) => notificationsPage({ isArchived, isRead: filter !== "unread", limit }),
  });

  const leadingRows = leading ?? NO_NOTIFICATIONS;
  const leadingSettled = offline || leadingRows.length > 0 || leadingDetails.type !== "unknown";
  const pageStatus =
    details?.type === "error" || details?.type === "complete" ? details.type : "loading";
  const status = pageStatus === "complete" && !leadingSettled ? "loading" : pageStatus;
  const pageRows = rows ?? NO_NOTIFICATIONS;
  const entries = useMemo(
    () =>
      status === "error" || !leadingSettled
        ? NO_ENTRIES
        : buildInboxEntries({ exhausted, leading: leadingRows, now, rows: pageRows }),
    [status, leadingSettled, exhausted, leadingRows, now, pageRows],
  );

  const restingScroll = useRestingScrollTop();
  const rowData = useMemo(() => ({ actions, now }), [actions, now]);

  useTabReselect(() => restingScroll.scrollToTop({ animated: true }));

  const shownFilter = useRef(filter);

  useEffect(() => {
    if (shownFilter.current === filter) return;
    shownFilter.current = filter;
    restingScroll.scrollToTop({ animated: false });
  }, [filter, restingScroll]);

  const retry = () => {
    if (details?.type === "error") details.retry();
    if (leadingDetails.type === "error") leadingDetails.retry();
  };

  return (
    <View className="flex-1">
      <LegendList
        refScrollView={restingScroll.scrollRef}
        testID="inboxScreen"
        data={entries}
        extraData={rowData}
        recycleItems
        estimatedItemSize={NOTIFICATION_ESTIMATE}
        getEstimatedItemSize={entryEstimate}
        maintainVisibleContentPosition={NOTIFICATIONS_MVCP}
        contentInsetAdjustmentBehavior="automatic"
        scrollEventThrottle={16}
        scrollToOverflowEnabled
        onScroll={restingScroll.onScroll}
        onScrollBeginDrag={restingScroll.onScrollBeginDrag}
        contentContainerStyle={{ paddingBottom: LIST_BOTTOM_PADDING + tabBarInset }}
        scrollIndicatorInsets={{ bottom: tabBarInset }}
        keyExtractor={entryKey}
        getItemType={(entry) => entry.kind}
        renderItem={withListRowKey(entryKey, ({ item }) =>
          item.kind === "day" ? (
            <DayHeader label={item.label} first={item.first} />
          ) : (
            <NotificationItem notification={item.notification} actions={actions} now={now} />
          ),
        )}
        ListHeaderComponent={
          entries.length > 0 ? <InboxListHeader filter={filter} onShowAll={onShowAll} /> : null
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
      {offline && entries.length > 0 ? (
        <Animated.View
          pointerEvents="none"
          className="absolute inset-x-0"
          style={{ top: headerHeight }}
          entering={presenceFadeIn(reduceMotion)}
          exiting={presenceFadeOut(reduceMotion)}
        >
          <OfflineBanner />
        </Animated.View>
      ) : null}
    </View>
  );
};
