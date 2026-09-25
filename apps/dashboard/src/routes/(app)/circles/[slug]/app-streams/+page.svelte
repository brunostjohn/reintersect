<script lang="ts">
  import type { PageProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import AppStreamsView from "$lib/components/teams/apps/AppStreamsView.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  const circleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: data.slug }));

  useTitle((titleStore) => {
    const circle = circleQuery.current;
    if (circle?.slug === data.slug && circle.emoji && circle.name) {
      titleStore.title = m.circles_apps_page_title({ emoji: circle.emoji, name: circle.name });
    }
  });
</script>

<AppStreamsView teamSlug={data.slug} />
