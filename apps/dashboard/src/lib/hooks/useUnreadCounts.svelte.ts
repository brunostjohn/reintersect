import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

// Single source of truth for unread counts so the window title, the dock badge,
// and any future indicators always agree. Snoozed notifications don't count.
export const useUnreadCounts = () => {
  const notificationsQuery = useZeroQuery(() =>
    queries.notifications.paginated({
      isRead: false,
      isArchived: false,
      dir: "backward",
      limit: 100,
    }),
  );
  const conversationsQuery = useZeroQuery(() => queries.people.conversations({ fromOthers: true }));

  const notifications = $derived(
    notificationsQuery.current?.filter((notification) => !notification.isSnoozed).length ?? 0,
  );
  const conversations = $derived(
    conversationsQuery.current?.reduce((acc, { unreadCount }) => acc + (unreadCount ?? 0), 0) ?? 0,
  );
  const total = $derived(notifications + conversations);

  return {
    get notifications() {
      return notifications;
    },
    get conversations() {
      return conversations;
    },
    get total() {
      return total;
    },
  };
};
