<script lang="ts">
  import type { ActivityItemSource } from "$lib/components/activity/activityEntry";
  import { activityEntryOf } from "$lib/components/activity/activityEntry";
  import { useStartupIdle } from "$lib/hooks/useStartupIdle.svelte";
  import ActivityEntryPrefetch from "./ActivityEntryPrefetch.svelte";
  import { unreadPreloadRows } from "./activityUnreadPreload";

  interface Props {
    rows: ReadonlyArray<ActivityItemSource>;
  }

  const { rows }: Props = $props();

  const idle = useStartupIdle();

  const entries = $derived(idle.current ? unreadPreloadRows(rows).map(activityEntryOf) : []);
</script>

{#each entries as entry (entry.id)}
  <ActivityEntryPrefetch {entry} />
{/each}
