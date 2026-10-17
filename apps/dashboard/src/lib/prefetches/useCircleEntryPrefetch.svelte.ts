import type { TTL } from "@reintersect/database/zero";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { queries } from "@reintersect/zero";
import { teamMemberReadState } from "@reintersect/zero/helpers";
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
  chat?: boolean;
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
  const catchUpTarget = $derived(options.chat ? undefined : target);
  const membership = useZeroQuery(
    () =>
      catchUpTarget ? queries.circles.meMember({ teamSlug: catchUpTarget.circleSlug }) : undefined,
    () => ({ ttl: options.ttl }),
  );
  usePrefetch(() => ({
    queries: target ? queries.appStreams.forCircle({ teamId: target.teamId }) : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      target && calls.flagValue ? queries.calls.liveForTeam({ teamId: target.teamId }) : undefined,
    ttl: options.ttl,
  }));
  const baseline = $derived.by(() => {
    const member = membership.current;
    if (!catchUpTarget || membership.stale || !member || member.teamId !== catchUpTarget.teamId)
      return;

    return visit.prefetchBaseline({
      ...catchUpTarget,
      persistedActivityId: teamMemberReadState(member).lastSeenActivityId,
    });
  });
  usePrefetch(() => ({
    queries:
      catchUpTarget && memoryExtras.current && baseline === null
        ? queries.memories.circleCore({ teamId: catchUpTarget.teamId })
        : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      catchUpTarget && memoryExtras.current && baseline !== undefined && baseline !== null
        ? queries.memories.sinceLastLook({
            afterMs: decodeUlidTime(baseline),
            teamId: catchUpTarget.teamId,
          })
        : undefined,
    ttl: options.ttl,
  }));
};
