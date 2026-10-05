import type { QueryResultType } from "@reintersect/database/zero";
import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

type CircleMembership = NonNullable<QueryResultType<typeof queries.circles.myCircles>>[number];
type Circle = NonNullable<CircleMembership["team"]>;

interface UseCircleAmbientActivityOptions {
  lastSeenActivityId: string | null;
  team: Pick<Circle, "id" | "messageBoardActivity">;
}

export const useCircleAmbientActivity = (options: () => UseCircleAmbientActivityOptions) => {
  const latestActivity = $derived(options().team.messageBoardActivity);
  const lastSeenActivityId = $derived(options().lastSeenActivityId);
  const teamId = $derived(options().team.id);
  const hasUnseenLatestActivity = $derived(
    latestActivity ? lastSeenActivityId === null || latestActivity.id > lastSeenActivityId : false,
  );
  const unseenActivityQuery = useZeroQuery(() =>
    hasUnseenLatestActivity
      ? queries.circles.unseenActivityByPost({
          afterActivityId: lastSeenActivityId ?? undefined,
          teamId,
        })
      : undefined,
  );
  const hasUnreadPostActivity = $derived(
    unseenActivityQuery.complete &&
      !unseenActivityQuery.stale &&
      (unseenActivityQuery.current?.some(
        ({ activity, subscribers }) =>
          activity !== undefined &&
          activity.teamId === teamId &&
          (lastSeenActivityId === null || activity.id > lastSeenActivityId) &&
          subscribers?.notificationPreference !== "muted" &&
          (subscribers?.lastSeenActivityId == null || subscribers.lastSeenActivityId < activity.id),
      ) ??
        false),
  );
  const isUnread = $derived(hasUnseenLatestActivity && hasUnreadPostActivity);

  return {
    get isUnread() {
      return isUnread;
    },
  };
};
