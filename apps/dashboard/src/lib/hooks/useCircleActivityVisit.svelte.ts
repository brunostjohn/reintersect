import { mutators, queries } from "@reintersect/zero";
import { useZero, useZeroQuery } from "$lib/components/zero";
import { useAppStartup } from "$lib/stores/appStartup.svelte";
import { useCircleActivityVisitContext } from "$lib/stores/circleActivityVisit.svelte";

interface ActivityCircle {
  id: string;
  latestActivityId: string | null;
  slug: string;
}

export const useCircleActivityVisit = (circle: () => ActivityCircle | undefined) => {
  const startup = useAppStartup();
  const visit = useCircleActivityVisitContext();
  const zero = useZero();
  const memberQuery = useZeroQuery(() => {
    const currentCircle = circle();
    return currentCircle ? queries.circles.meMember({ teamSlug: currentCircle.slug }) : undefined;
  });

  const currentVisit = $derived.by(() => {
    const currentCircle = circle();
    const member = memberQuery.current;
    if (currentCircle === undefined || member?.teamId !== currentCircle.id) return;

    return {
      circle: currentCircle,
      member,
      lastLookActivityId: visit.baseline({
        circleSlug: currentCircle.slug,
        persistedActivityId: member.lastSeenActivityId,
        teamId: currentCircle.id,
      }),
    };
  });

  const pendingAdvance = $derived.by(() => {
    if (currentVisit === undefined) return;

    const { id: teamId, latestActivityId } = currentVisit.circle;
    if (
      latestActivityId === null ||
      (currentVisit.member.lastSeenActivityId !== null &&
        currentVisit.member.lastSeenActivityId >= latestActivityId)
    ) {
      return;
    }

    return { activityId: latestActivityId, teamId };
  });

  $effect(() => {
    if (startup?.pending) return;

    const pending = pendingAdvance;
    if (pending === undefined || !visit.beginAdvance(pending.teamId, pending.activityId)) return;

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

  return {
    get lastLookActivityId() {
      return currentVisit?.lastLookActivityId;
    },
    get ready() {
      return currentVisit !== undefined;
    },
  };
};
