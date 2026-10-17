import type { TTL } from "@reintersect/database/zero";
import { queries } from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";

interface StreamCardsPrefetchOptions {
  readonly teamId: string | undefined;
  readonly ttl?: TTL | undefined;
}

export const useStreamCardsPrefetch = (getOptions: () => StreamCardsPrefetchOptions) => {
  const options = $derived(getOptions());

  usePrefetch(() => ({
    queries:
      options.teamId === undefined
        ? undefined
        : queries.circleChat.recentCards({ teamId: options.teamId }),
    ttl: options.ttl,
  }));
};
