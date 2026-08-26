import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import { useTimeout } from "@reintersect/ui";
import { Duration } from "effect";
import {
  getNextCircleNotificationUnmuteAt,
  isCircleNotificationMuted,
} from "./circleNotificationMute";

type PostActivity = QueryResultType<typeof queries.posts.myUnreadActivity>;

export const useVisiblePostActivity = (activity: () => PostActivity | undefined) => {
  let currentTime = $state(Date.now());

  const visibility = $derived.by(() => {
    const rows = activity();
    if (rows === undefined) return { current: [], nextUnmuteAt: null };

    const current = rows.filter(
      ({ teamMember }) => !isCircleNotificationMuted(teamMember, currentTime),
    );
    const nextUnmuteAt = rows.reduce<number | null>((earliest, { teamMember }) => {
      const unmuteAt = getNextCircleNotificationUnmuteAt(teamMember, currentTime);
      if (unmuteAt === null) return earliest;
      if (earliest === null) return unmuteAt;

      return Math.min(earliest, unmuteAt);
    }, null);

    return { current, nextUnmuteAt };
  });
  const expiry = useTimeout(() => ({
    time:
      visibility.nextUnmuteAt === null
        ? Duration.infinity
        : Duration.millis(Math.max(0, visibility.nextUnmuteAt - Date.now())),
    execute: () => {
      currentTime = Date.now();
    },
  }));

  $effect(() => {
    if (visibility.nextUnmuteAt === null) {
      expiry.stop();
      return;
    }

    expiry.start();
    return expiry.stop;
  });

  return {
    get current() {
      return visibility.current;
    },
  };
};
