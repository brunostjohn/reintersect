<script lang="ts">
  import { getCircleMembersCountQuery, queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();

  usePrefetch(() => ({
    queries: queries.circles.thisCircle({ circleSlug: slug }),
    ttl: INTENT_PREFETCH_TTL,
  }));
  usePrefetch(() => ({
    queries: queries.circles.meMember({ teamSlug: slug }),
    ttl: INTENT_PREFETCH_TTL,
  }));
  usePrefetch(() => ({
    queries: getCircleMembersCountQuery({ circleSlug: slug }),
    ttl: INTENT_PREFETCH_TTL,
  }));
</script>
