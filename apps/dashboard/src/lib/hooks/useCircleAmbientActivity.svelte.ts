import type { QueryResultType } from "@reintersect/database/zero";
import { mutators, queries } from "@reintersect/zero";
import { page } from "$app/state";
import { useZero, useZeroQuery } from "$lib/components/zero";
import { useAppStartup } from "$lib/stores/appStartup.svelte";
import { useCircleActivityVisitContext } from "$lib/stores/circleActivityVisit.svelte";
import { getRecentPostId } from "$lib/stores/recentPostHistory.svelte";

type CircleMembership = NonNullable<QueryResultType<typeof queries.circles.myCircles>>[number];
type Circle = NonNullable<CircleMembership["team"]>;

interface UseCircleAmbientActivityOptions {
  lastSeenActivityId: string | null;
  team: Pick<Circle, "id" | "messageBoardActivity">;
}

export const useCircleAmbientActivity = (options: () => UseCircleAmbientActivityOptions) => {
  const startup = useAppStartup();
  const zero = useZero();
  const visit = useCircleActivityVisitContext();

  const latestActivity = $derived(options().team.messageBoardActivity);
  const lastSeenActivityId = $derived(options().lastSeenActivityId);
  const teamId = $derived(options().team.id);
  const currentPostId = $derived(getRecentPostId(page.url.pathname));
  const hasUnseenLatestActivity = $derived(
    latestActivity ? lastSeenActivityId === null || latestActivity.id > lastSeenActivityId : false,
  );

  const otherUnseenActivityArgs = $derived.by(() => {
    if (!(hasUnseenLatestActivity && currentPostId) || latestActivity?.postId !== currentPostId) {
      return;
    }

    return {
      afterActivityId: lastSeenActivityId ?? undefined,
      excludedPostId: currentPostId,
      teamId,
    };
  });
  const otherUnseenActivityQuery = useZeroQuery(() =>
    otherUnseenActivityArgs
      ? queries.circles.unseenActivityOutsidePost(otherUnseenActivityArgs)
      : undefined,
  );

  const pendingAdvance = $derived.by(() => {
    if (
      !(latestActivity && otherUnseenActivityArgs) ||
      otherUnseenActivityQuery.stale ||
      !otherUnseenActivityQuery.notFound
    ) {
      return;
    }

    return { activityId: latestActivity.id, teamId };
  });

  $effect(() => {
    if (startup?.pending) return;

    const pending = pendingAdvance;
    if (!(pending && visit.beginAdvance(pending.teamId, pending.activityId))) return;

    const { server } = zero.mutate(
      mutators.teamMember.markActivitySeen({
        teamId: pending.teamId,
        throughActivityId: pending.activityId,
      }),
    );

    void server.then(
      (result) => {
        if (result.type === "error") visit.retryAdvance(pending.teamId, pending.activityId);
      },
      () => visit.retryAdvance(pending.teamId, pending.activityId),
    );
  });

  const isUnread = $derived.by(() => {
    if (!hasUnseenLatestActivity) return false;
    if (!otherUnseenActivityArgs) return true;

    return (
      !(otherUnseenActivityQuery.stale || otherUnseenActivityQuery.error) &&
      Boolean(otherUnseenActivityQuery.current)
    );
  });

  return {
    get isUnread() {
      return isUnread;
    },
  };
};
