<script lang="ts">
  import { untrack } from "svelte";
  import StoriesPlayground from "$lib/components/stories/StoriesPlayground.svelte";
  import StoriesScreen from "$lib/components/stories/StoriesScreen.svelte";
  import {
    POPULATED_STORIES,
    STORY_BRIEF_SENTENCES,
  } from "$lib/components/stories/storiesFixtures";
  import { SUMMARY_HEIGHT_KEY } from "./timelineSummaryReserve";

  interface Props {
    remembered: boolean;
  }

  const { remembered }: Props = $props();

  let arrived = $state(untrack(() => remembered));
  let visit = $state(0);

  const brief = $derived(arrived ? STORY_BRIEF_SENTENCES : "loading");

  const forgetSummaryHeight = () => {
    try {
      localStorage.removeItem(SUMMARY_HEIGHT_KEY);

      return true;
    } catch {
      return false;
    }
  };

  const revisit = () => {
    visit += 1;
    arrived = false;
  };

  if (!untrack(() => remembered)) forgetSummaryHeight();
</script>

<input type="checkbox" hidden data-summary-cue="revisit" onchange={revisit}>
<input type="checkbox" hidden data-summary-cue="arrive" onchange={() => (arrived = true)}>

{#key visit}
  <StoriesPlayground rows={POPULATED_STORIES} {brief}>
    <StoriesScreen />
  </StoriesPlayground>
{/key}
