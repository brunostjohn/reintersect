import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import { isNotificationMuteActive, nextNotificationUnmuteAt } from "@reintersect/effect/schema";
import { NOTIFICATION_MUTE_TIMER_MAX_MS } from "./useNotificationMuteWindow.svelte";

type PostActivity = QueryResultType<typeof queries.posts.myUnreadActivity>;

export const useVisiblePostActivity = (activity: () => PostActivity | undefined) => {
  let currentTime = $state(Date.now());

  const visibility = $derived.by(() => {
    const rows = activity();
    if (rows === undefined) return { current: [], nextUnmuteAt: null };

    const current = rows.filter(
      ({ teamMember }) => !isNotificationMuteActive(teamMember, currentTime),
    );
    const nextUnmuteAt = rows.reduce<number | null>((earliest, { teamMember }) => {
      const unmuteAt = nextNotificationUnmuteAt(teamMember, currentTime);
      if (unmuteAt === null) return earliest;
      if (earliest === null) return unmuteAt;

      return Math.min(earliest, unmuteAt);
    }, null);

    return { current, nextUnmuteAt };
  });
  $effect(() => {
    const { nextUnmuteAt } = visibility;
    if (nextUnmuteAt === null) return;

    const expiry = setTimeout(
      () => {
        currentTime = Date.now();
      },
      Math.min(NOTIFICATION_MUTE_TIMER_MAX_MS, Math.max(0, nextUnmuteAt - Date.now())),
    );

    return () => clearTimeout(expiry);
  });

  return {
    get current() {
      return visibility.current;
    },
  };
};
