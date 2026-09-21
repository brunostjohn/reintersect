import type { TTL } from "@reintersect/database/zero";
import { getInitialCircleFeedQuery, queries } from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { useZeroQuery } from "$lib/components/zero";
import { useCircleActivityVisitContext } from "$lib/stores/circleActivityVisit.svelte";
import { useCircleFeedPageSize } from "$lib/stores/circleFeedPageSize";

interface CircleFeedPrefetchTarget {
  circleSlug: string;
  teamId?: string;
}

interface UseCircleFeedPrefetchOptions {
  getTarget: () => CircleFeedPrefetchTarget | undefined;
  ttl?: TTL;
}

export const useCircleFeedPrefetch = ({ getTarget, ttl }: UseCircleFeedPrefetchOptions) => {
  const visit = useCircleActivityVisitContext();
  const pageSize = useCircleFeedPageSize();
  const memberQuery = useZeroQuery(
    () => {
      const target = getTarget();
      return target ? queries.circles.meMember({ teamSlug: target.circleSlug }) : undefined;
    },
    { ttl },
  );

  const _memberPrefetch = usePrefetch(() => {
    const target = getTarget();
    return {
      queries: target ? queries.circles.meMember({ teamSlug: target.circleSlug }) : undefined,
      ttl,
    };
  });

  const teamId = $derived.by(() => {
    const target = getTarget();
    return memberQuery.current?.teamId === target?.teamId ? target?.teamId : undefined;
  });

  const afterActivityId = $derived.by(() => {
    const target = getTarget();
    const member = memberQuery.current;
    if (target === undefined || member === undefined || teamId === undefined) return;

    return (
      visit.prefetchBaseline({
        circleSlug: target.circleSlug,
        persistedActivityId: member.lastSeenActivityId,
        teamId,
      }) ?? undefined
    );
  });

  const _feedPrefetch = usePrefetch(() => ({
    queries:
      teamId === undefined
        ? undefined
        : getInitialCircleFeedQuery({ afterActivityId, limit: pageSize, teamId }),
    ttl,
  }));
};
