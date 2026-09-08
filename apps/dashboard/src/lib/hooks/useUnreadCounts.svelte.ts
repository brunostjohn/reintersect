import { queries } from "@reintersect/zero";
import { page } from "$app/state";
import { useZeroQuery } from "$lib/components/zero";
import { getRecentPostId } from "$lib/stores/recentPostHistory.svelte";
import { useVisiblePostActivity } from "./useVisiblePostActivity.svelte";

export const useUnreadCounts = () => {
  const notificationsQuery = useZeroQuery(() =>
    queries.notifications.list({
      isRead: false,
      isArchived: false,
    }),
  );
  const postActivityQuery = useZeroQuery(() => queries.posts.myUnreadActivity());
  const peopleQuery = useZeroQuery(() => queries.people.myPeople());
  const visiblePostActivity = useVisiblePostActivity(() => postActivityQuery.current);
  const currentPostId = $derived(getRecentPostId(page.url.pathname));

  const notifications = $derived(
    notificationsQuery.current?.filter(({ isSnoozed }) => !isSnoozed).length ?? 0,
  );
  const conversations = $derived(
    peopleQuery.current
      ?.flatMap(({ fromConversations }) => fromConversations)
      .reduce(
        (count, { unreadCount, markedUnreadAt }) =>
          count + Math.max(unreadCount ?? 0, markedUnreadAt != null ? 1 : 0),
        0,
      ) ?? 0,
  );
  const postActivity = $derived(visiblePostActivity.current.length);
  const badgeCount = $derived(postActivity + conversations);
  const complete = $derived(postActivityQuery.complete && peopleQuery.complete);
  const circleCounts = $derived(
    visiblePostActivity.current.reduce<Record<string, number>>((counts, { postId, teamMember }) => {
      if (teamMember !== undefined && postId !== currentPostId) {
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
