import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";
import { useVisiblePostActivity } from "./useVisiblePostActivity.svelte";

export const useUnreadCounts = () => {
  const notificationsQuery = useZeroQuery(() =>
    queries.notifications.list({
      isRead: false,
      isArchived: false,
    }),
  );
  const postActivityQuery = useZeroQuery(() => queries.posts.myUnreadActivity());
  const conversationsQuery = useZeroQuery(() => queries.people.conversations({ fromOthers: true }));
  const visiblePostActivity = useVisiblePostActivity(() => postActivityQuery.current);

  const notifications = $derived(
    notificationsQuery.current?.filter(({ isSnoozed }) => !isSnoozed).length ?? 0,
  );
  const conversations = $derived(
    conversationsQuery.current?.reduce((count, { unreadCount }) => count + (unreadCount ?? 0), 0) ??
      0,
  );
  const postActivity = $derived(visiblePostActivity.current.length);
  const badgeCount = $derived(postActivity + conversations);
  const complete = $derived(postActivityQuery.complete && conversationsQuery.complete);
  const circleCounts = $derived(
    visiblePostActivity.current.reduce<Record<string, number>>((counts, { teamMember }) => {
      if (teamMember !== undefined) {
        counts[teamMember.teamId] = (counts[teamMember.teamId] ?? 0) + 1;
      }
      return counts;
    }, {}),
  );

  return {
    get notifications() {
      return notifications;
    },
    get conversations() {
      return conversations;
    },
    get postActivity() {
      return postActivity;
    },
    get badgeCount() {
      return badgeCount;
    },
    get complete() {
      return complete;
    },
    get circleCounts() {
      return circleCounts;
    },
  };
};
