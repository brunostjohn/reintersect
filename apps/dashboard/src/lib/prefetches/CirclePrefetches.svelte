<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { useCircleFeedPrefetch } from "$lib/prefetches/useCircleFeedPrefetch.svelte";

  interface Props {
    slug: string;
    teamId: string;
  }

  const { slug, teamId }: Props = $props();

  const _thisCirclePrefetch = usePrefetch(() => ({
    queries: queries.circles.thisCircle({ circleSlug: slug }),
  }));

  useCircleFeedPrefetch({
    getTarget: () => ({ circleSlug: slug, teamId }),
  });
</script>
