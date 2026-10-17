<script lang="ts">
  import type { AppTabOpener } from "$lib/components/agents/panel/app/types";
  import { untrack } from "svelte";
  import { provideAppTabNavigator } from "$lib/components/agents/panel/app/appTabNavigator.svelte";
  import AppPreviewCard from "./AppPreviewCard.svelte";

  interface Props {
    opener?: AppTabOpener;
  }

  const { opener }: Props = $props();

  const provided = untrack(() => opener);

  if (provided !== undefined) provideAppTabNavigator(provided);
</script>

<AppPreviewCard
  app={{ appId: "app-standup-poll", name: "Standup Poll", iconAssetId: null }}
  versionNumber={3}
  playgroundHref="/dev/app-standup-poll?version=version-standup-poll-3"
/>
