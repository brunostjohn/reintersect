import { queries } from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { usePrefetchIntent } from "./usePrefetchIntent.svelte";

export const useOrgMembersPrefetchIntent = () => {
  const intent = usePrefetchIntent();
  const _prefetch = usePrefetch(() => ({
    queries: intent.active ? queries.orgs.orgMembers({ search: undefined }) : undefined,
    ttl: "1m",
  }));

  return intent;
};
