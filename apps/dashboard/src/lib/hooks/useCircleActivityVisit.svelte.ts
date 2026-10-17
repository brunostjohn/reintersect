import type { TeamHeadSource } from "@reintersect/zero/helpers";
import { mutators, queries } from "@reintersect/zero";
import { teamHead, teamMemberReadState } from "@reintersect/zero/helpers";
import { useZero, useZeroQuery } from "$lib/components/zero";
import { useAppStartup } from "$lib/stores/appStartup.svelte";
import { useCircleActivityVisitContext } from "$lib/stores/circleActivityVisit.svelte";

interface ActivityCircle extends TeamHeadSource {
  readonly id: string;
  readonly slug: string;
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

    const { lastSeenActivityId } = teamMemberReadState(member);

    return {
      teamId: currentCircle.id,
      latestActivityId: teamHead(currentCircle).latestActivityId,
      lastSeenActivityId,
      lastLookActivityId: visit.baseline({
        circleSlug: currentCircle.slug,
        persistedActivityId: lastSeenActivityId,
        teamId: currentCircle.id,
      }),
    };
  });

  const pendingAdvance = $derived.by(() => {
    if (currentVisit === undefined) return;

    const { teamId, latestActivityId, lastSeenActivityId } = currentVisit;
    if (
      latestActivityId === null ||
      (lastSeenActivityId !== null && lastSeenActivityId >= latestActivityId)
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
