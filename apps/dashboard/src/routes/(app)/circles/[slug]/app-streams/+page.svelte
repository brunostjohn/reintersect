<script lang="ts">
  import type { PageProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import AppStreamsView from "$lib/components/teams/apps/AppStreamsView.svelte";
  import { useCircle, useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  const circleState = useCircle(() => data.slug);
  const circle = $derived(circleState.circle);
  const circleConnection = useCircleConnection(() => circle?.id);

  useTitle((titleStore) => {
    const counterpart = circleConnection.identity?.counterpart;

    if (counterpart) {
      titleStore.title = m.circles_apps_page_title({ emoji: "", name: counterpart.displayName });
    } else if (circle?.slug === data.slug && circle.emoji && circle.name) {
      titleStore.title = m.circles_apps_page_title({ emoji: circle.emoji, name: circle.name });
    }
  });
</script>

<AppStreamsView teamSlug={data.slug} />
