import type { NotificationFilter } from "@/components/notifications/types";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { NotificationFilterMenu } from "@/components/notifications/NotificationFilterMenu";
import { NotificationList } from "@/components/notifications/NotificationList";
import { useInboxClock } from "@/components/notifications/useInboxClock";
import { requestInboxPushPermission } from "@/hooks/usePushNotifications";
import { haptics } from "@/lib/haptics";

export const NotificationInbox = () => {
  const [filter, setFilter] = useState<NotificationFilter>("none");
  const now = useInboxClock();
  const [unread] = useQuery(queries.notifications.badge({ isArchived: false }));
  const [archived] = useQuery(queries.notifications.badge({ isArchived: true }));
  const counts = { archived: archived?.length ?? 0, unread: unread?.length ?? 0 };

  useFocusEffect(
    useCallback(() => {
      const frame = requestAnimationFrame(() => {
        requestInboxPushPermission().catch(captureException);
      });
      return () => cancelAnimationFrame(frame);
    }, []),
  );

  const selectFilter = (next: NotificationFilter) => {
    haptics.select();
    setFilter((current) => (current === next ? "none" : next));
  };

  return (
    <>
      <NotificationFilterMenu filter={filter} counts={counts} onSelect={selectFilter} />
      <NotificationList
        filter={filter}
        counts={counts}
        now={now}
        onShowAll={() => selectFilter("none")}
      />
    </>
  );
};
