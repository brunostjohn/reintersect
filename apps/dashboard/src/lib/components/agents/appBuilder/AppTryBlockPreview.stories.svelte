<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppBuilderStoryHost from "./AppBuilderStoryHost.svelte";
  import AppTryBlockPreview from "./AppTryBlockPreview.svelte";
  import { STORY_TRY_ATTRS } from "./storyFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/App try block preview",
    component: AppTryBlockPreview,
  });
</script>

{#snippet preview(block: "live" | "loading" | "removed" | "error")}
  <AppBuilderStoryHost {block}>
    <AppTryBlockPreview attrs={STORY_TRY_ATTRS} />
  </AppBuilderStoryHost>
{/snippet}

<Story name="Live block" asChild>{@render preview("live")}</Story>

<Story name="Block loading" asChild>{@render preview("loading")}</Story>

<Story name="Block no longer there" asChild>{@render preview("removed")}</Story>

<Story name="Block failed to load" asChild>{@render preview("error")}</Story>
