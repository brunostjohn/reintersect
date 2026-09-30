<script lang="ts">
  import type { PageProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import AppStreamsView from "$lib/components/teams/apps/AppStreamsView.svelte";
  import { useCircle, useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  const circleState = useCircle(() => data.slug);

  useTitle((titleStore) => {
    const { circle } = circleState;
    if (circle?.slug === data.slug && circle.emoji && circle.name) {
      titleStore.title = m.circles_apps_page_title({ emoji: circle.emoji, name: circle.name });
    }
  });
</script>

<AppStreamsView teamSlug={data.slug} />
