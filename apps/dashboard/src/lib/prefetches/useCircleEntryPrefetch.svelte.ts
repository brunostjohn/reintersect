import type { TTL } from "@reintersect/database/zero";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { queries } from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { useZeroQuery } from "$lib/components/zero";
import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";
import { useMemoryExtrasFeature } from "$lib/hooks/useMemoryExtrasFeature.svelte";
import { useCircleActivityVisitContext } from "$lib/stores/circleActivityVisit.svelte";

interface CircleEntryPrefetchTarget {
  circleSlug: string;
  teamId: string;
}

interface CircleEntryPrefetchOptions {
  target: CircleEntryPrefetchTarget | undefined;
  ttl?: TTL;
}

export const useCircleEntryPrefetch = (getOptions: () => CircleEntryPrefetchOptions) => {
  const visit = useCircleActivityVisitContext();
  const memoryExtras = useMemoryExtrasFeature();
  const calls = useFeatureFlag(
    () => "calls",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
  const options = $derived(getOptions());
  const target = $derived(options.target);
  const membership = useZeroQuery(
    () => (target ? queries.circles.meMember({ teamSlug: target.circleSlug }) : undefined),
    () => ({ ttl: options.ttl }),
  );
  usePrefetch(() => ({
    queries: target ? queries.appStreams.forCircle({ teamId: target.teamId }) : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      target && calls.flagValue ? queries.calls.forTeam({ teamId: target.teamId }) : undefined,
    ttl: options.ttl,
  }));
  const baseline = $derived.by(() => {
    const member = membership.current;
    if (!target || membership.stale || !member || member.teamId !== target.teamId) return;

    return visit.prefetchBaseline({
      ...target,
      persistedActivityId: member.lastSeenActivityId,
    });
  });
  usePrefetch(() => ({
    queries:
      target && memoryExtras.current && baseline === null
        ? queries.memories.circleCore({ teamId: target.teamId })
        : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      target && memoryExtras.current && baseline !== undefined && baseline !== null
        ? queries.memories.sinceLastLook({
            afterMs: decodeUlidTime(baseline),
            teamId: target.teamId,
          })
        : undefined,
    ttl: options.ttl,
  }));
};
