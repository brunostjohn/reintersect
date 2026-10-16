<script lang="ts">
  import type { StoryRows } from "./AppsStoryProvider.svelte";
  import AppsStoryProvider from "./AppsStoryProvider.svelte";
  import DeveloperApps from "./DeveloperApps.svelte";

  interface Props {
    apps: StoryRows<ReadonlyArray<unknown>>;
  }

  const { apps }: Props = $props();
</script>

<AppsStoryProvider {apps}>
  <DeveloperApps />
</AppsStoryProvider>
