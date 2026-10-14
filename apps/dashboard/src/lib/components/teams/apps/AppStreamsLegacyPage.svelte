<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import { useCircle, useTitle } from "$lib/hooks";
  import AppStreamsView from "./AppStreamsView.svelte";

  interface Props {
    teamSlug: string;
  }

  const { teamSlug }: Props = $props();

  const circleState = useCircle(() => teamSlug);
  const circle = $derived(circleState.circle);
  const circleConnection = useCircleConnection(() => circle?.id);

  useTitle((titleStore) => {
    const counterpart = circleConnection.identity?.counterpart;

    if (counterpart) {
      titleStore.title = m.circles_apps_page_title({ emoji: "", name: counterpart.displayName });
    } else if (circle?.slug === teamSlug && circle.emoji && circle.name) {
      titleStore.title = m.circles_apps_page_title({ emoji: circle.emoji, name: circle.name });
    }
  });
</script>

<AppStreamsView {teamSlug} />
