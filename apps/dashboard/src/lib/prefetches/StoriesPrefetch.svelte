<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { getInitialStoriesPageQuery } from "$lib/components/stories/storiesPage";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";

  const _pagePrefetch = usePrefetch(() => ({
    queries: getInitialStoriesPageQuery({ view: "live", q: undefined }),
    ttl: INTENT_PREFETCH_TTL,
  }));
  const _briefPrefetch = usePrefetch(() => ({
    queries: queries.stories.brief(),
    ttl: INTENT_PREFETCH_TTL,
  }));
</script>
