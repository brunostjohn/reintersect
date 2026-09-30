<script module lang="ts">
  import type { CallDoIt } from "$lib/components/calls/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import { STORY_DO_ITS } from "$lib/components/calls/stories/liveFixtures";
  import CallChatSystemLine from "./CallChatSystemLine.svelte";

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const LONG_ANSWER: CallDoIt = {
    ...STORY_DO_ITS.done,
    summary:
      "Q2 revenue closed at 412k, up 18% on Q1. Annual plans were 31% of new sales, churn held at 2.1%, and the Northwind expansion landed in the last week of June, which accounts for most of the jump in seats. Enterprise pipeline is thinner than Q1.",
  };

  const LONG_REQUEST: CallDoIt = {
    ...STORY_DO_ITS.running,
    task: "Pull the Q2 numbers by plan, compare annual against monthly and flag any churn above 3%",
  };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Chat system line",
    component: CallChatSystemLine,
  });
</script>

{#snippet line(doIt: CallDoIt)}
  <CallStoryFrame class="w-full max-w-[360px] pb-3">
    <CallChatSystemLine {doIt} />
  </CallStoryFrame>
{/snippet}

<Story asChild name="On it">{@render line(STORY_DO_ITS.running)}</Story>

<Story asChild name="Long request">{@render line(LONG_REQUEST)}</Story>

<Story asChild name="Answered">{@render line(STORY_DO_ITS.done)}</Story>

<Story asChild name="Long answer">{@render line(LONG_ANSWER)}</Story>

<Story asChild name="Done without a summary">
  {@render line({ ...STORY_DO_ITS.done, summary: null })}
</Story>

<Story asChild name="Couldn't finish">{@render line(STORY_DO_ITS.failed)}</Story>

<Story asChild name="Long request on a phone" globals={PHONE}> {@render line(LONG_REQUEST)} </Story>

<Story asChild name="Long answer on a phone" globals={PHONE}> {@render line(LONG_ANSWER)} </Story>
