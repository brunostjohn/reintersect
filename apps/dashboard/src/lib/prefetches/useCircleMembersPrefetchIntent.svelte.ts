import { CIRCLE_MEMBERS_PAGE_SIZE, getCircleMembersPageQuery, queries } from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "./usePrefetchIntent.svelte";

export const useCircleMembersPrefetchIntent = (getSlug: () => string) => {
  const intent = usePrefetchIntent();
  const slug = $derived(getSlug());

  usePrefetch(() => ({
    queries: intent.active ? queries.circles.findBySlug({ teamSlug: slug }) : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));
  usePrefetch(() => ({
    queries: intent.active
      ? getCircleMembersPageQuery({
          circleSlug: slug,
          dir: "backward",
          limit: CIRCLE_MEMBERS_PAGE_SIZE,
          start: null,
        })
      : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));

  return intent;
};
