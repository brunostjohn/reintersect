<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppPreviewCard from "./AppPreviewCard.svelte";
  import { STORY_APP_ID } from "./storyFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/App preview card",
    component: AppPreviewCard,
  });

  const PLAYGROUND = "/dev/app-standup-poll?version=version-standup-poll-3";
</script>

{#snippet card(name: string, versionNumber: number)}
  <div class="bg-background mx-auto max-w-xl p-4">
    <AppPreviewCard
      app={{ appId: STORY_APP_ID, name, iconAssetId: null }}
      {versionNumber}
      playgroundHref={PLAYGROUND}
    />
  </div>
{/snippet}

<Story name="Ready" asChild>{@render card("Standup Poll", 3)}</Story>

<Story name="Long app name" asChild>
  {@render card("Quarterly planning retrospective and roadmap voting board", 128)}
</Story>

<Story name="Narrow chat panel" asChild>
  <div class="bg-background w-[320px] p-4">
    <AppPreviewCard
      app={{ appId: STORY_APP_ID, name: "Standup Poll", iconAssetId: null }}
      versionNumber={3}
      playgroundHref={PLAYGROUND}
    />
  </div>
</Story>
