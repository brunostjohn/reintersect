import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

// Single source of truth for unread counts so the window title, the dock badge,
// the sidebar "Home" badge, and the per-circle badges always agree. Snoozed
// notifications never count. Backed by the non-paginated `list` query so every
// unread notification is admitted into the client view (the paginated variant
// caps at a page size, which silently under-counts once the backlog grows).
export const useUnreadCounts = () => {
  const notificationsQuery = useZeroQuery(() =>
    queries.notifications.list({
      isRead: false,
      isArchived: false,
    }),
  );
  const conversationsQuery = useZeroQuery(() => queries.people.conversations({ fromOthers: true }));

  const unreadNotifications = $derived(
    notificationsQuery.current?.filter((notification) => !notification.isSnoozed) ?? [],
  );

  const notifications = $derived(unreadNotifications.length);
  const conversations = $derived(
    conversationsQuery.current?.reduce((acc, { unreadCount }) => acc + (unreadCount ?? 0), 0) ?? 0,
  );
  const total = $derived(notifications + conversations);
  const complete = $derived(notificationsQuery.complete && conversationsQuery.complete);

  // Per-circle unread counts for the sidebar circle list, derived from the same
  // filtered set so they can never diverge from the totals above.
  const circleCounts = $derived(
    unreadNotifications
      // @ts-expect-error - these attrs are just generic json, we ball
      .filter(({ data: { tags } = { tags: [] } }) => (tags as string[])?.includes("circles"))
      .reduce(
        // @ts-expect-error - these attrs are just generic json, we ball
        (acc, { data: { circleId } = { circleId: undefined } }) => {
          if (circleId) {
            acc[circleId as string] = (acc[circleId as string] || 0) + 1;
          }
          return acc;
        },
        {} as Record<string, number>,
      ),
  );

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
    get complete() {
      return complete;
    },
    get circleCounts() {
      return circleCounts;
    },
  };
};
