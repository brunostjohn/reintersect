import type { TTL } from "@reintersect/database/zero";
import { getInitialCircleFeedQuery } from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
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
  const pageSize = useCircleFeedPageSize();
  const teamId = $derived(getTarget()?.teamId);

  const _feedPrefetch = usePrefetch(() => ({
    queries:
      teamId === undefined ? undefined : getInitialCircleFeedQuery({ limit: pageSize, teamId }),
    ttl,
  }));
};
