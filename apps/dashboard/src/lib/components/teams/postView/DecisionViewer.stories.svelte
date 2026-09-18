<script module lang="ts">
  import type { DecisionStoryState } from "$storybook/decisionFixtures.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DecisionStoryProvider from "$storybook/DecisionStoryProvider.svelte";
  import { DECISION_STORY_IDS } from "$storybook/decisionFixtures.ts";
  import DecisionViewer from "./DecisionViewer.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Decisions/Decision viewer",
    component: DecisionViewer,
    parameters: { layout: "fullscreen" },
  });
</script>

<script lang="ts">
  let decisionId = $state(DECISION_STORY_IDS.decisionId);
</script>

{#snippet viewer(state: DecisionStoryState)}
  <DecisionStoryProvider {state}>
    <DecisionViewer
      {decisionId}
      postId={DECISION_STORY_IDS.postId}
      teamId={DECISION_STORY_IDS.teamId}
      open
      onselect={(id) => (decisionId = id)}
    />
  </DecisionStoryProvider>
{/snippet}

<Story asChild name="Loading">{@render viewer("loading")}</Story>
<Story asChild name="Error">{@render viewer("error")}</Story>
<Story asChild name="Unavailable">{@render viewer("unavailable")}</Story>
<Story asChild name="Current">{@render viewer("populated")}</Story>
<Story asChild name="Superseded">{@render viewer("superseded")}</Story>
<Story asChild name="Replacement date loading">{@render viewer("successor-loading")}</Story>
<Story asChild name="Replacement date unavailable">{@render viewer("successor-error")}</Story>
<Story asChild name="Removed">{@render viewer("removed")}</Story>
<Story asChild name="Long decision">{@render viewer("long-history")}</Story>
