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

  const _feedPrefetch = usePrefetch(() => {
    const target = getTarget();
    const member = memberQuery.current;
    if (target?.teamId === undefined || member?.teamId !== target.teamId) {
      return { queries: undefined, ttl };
    }

    const afterActivityId =
      visit.prefetchBaseline({
        circleSlug: target.circleSlug,
        persistedActivityId: member.lastSeenActivityId,
        teamId: target.teamId,
      }) ?? undefined;

    return {
      queries: getInitialCircleFeedQuery({
        afterActivityId,
        limit: pageSize,
        teamId: target.teamId,
      }),
      ttl,
    };
  });
};
