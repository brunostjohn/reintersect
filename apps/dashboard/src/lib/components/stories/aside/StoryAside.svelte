<script lang="ts">
  import type { StoryByIdResult, StoryPhaseChangeRow } from "@reintersect/zero";
  import type { JSONContent } from "@tiptap/core";
  import { m } from "@reintersect/copy/messages";
  import { Array, Option } from "effect";
  import StoryLiveActivity from "$lib/components/stories/live/StoryLiveActivity.svelte";
  import StoryLiveConversations from "$lib/components/stories/live/StoryLiveConversations.svelte";
  import StoryLiveDecisions from "$lib/components/stories/live/StoryLiveDecisions.svelte";
  import StoryLivePeople from "$lib/components/stories/live/StoryLivePeople.svelte";
  import StoryLiveSettled from "$lib/components/stories/live/StoryLiveSettled.svelte";
  import StoryStatusLine from "$lib/components/stories/page/StoryStatusLine.svelte";
  import { STORY_ASIDE_HEADER_CLASS, STORY_ASIDE_HEADING_CLASS } from "./asidePanelClasses";
  import StoryHistoryPanel from "./StoryHistoryPanel.svelte";

  type StoryAsideRow = NonNullable<StoryByIdResult>;

  interface Props {
    story: StoryAsideRow;
    phaseChanges: ReadonlyArray<StoryPhaseChangeRow>;
    historyBlocks: ReadonlyArray<JSONContent>;
    composing?: boolean;
  }

  const { story, phaseChanges, historyBlocks, composing = false }: Props = $props();

  const statusHeadingId = $props.id();

  const latestChange = $derived(Option.getOrUndefined(Array.head(phaseChanges)));
</script>

<div class="flex min-w-0 flex-col gap-7" data-story-aside-panels="">
  {#if !composing}
    <section class="flex min-w-0 flex-col" aria-labelledby={statusHeadingId}>
      <header class={STORY_ASIDE_HEADER_CLASS}>
        <h3 id={statusHeadingId} class={STORY_ASIDE_HEADING_CLASS}>
          {m.stories_page_status_title()}
        </h3>
      </header>
      <StoryStatusLine {story} change={latestChange} />
    </section>
  {/if}

  <StoryLivePeople storyId={story.id} />

  <StoryLiveConversations storyId={story.id} />

  <StoryLiveDecisions storyId={story.id} />

  <StoryLiveActivity storyId={story.id} />

  <StoryLiveSettled storyId={story.id} />

  {#if !composing}
    <StoryHistoryPanel storyId={story.id} blocks={historyBlocks} {phaseChanges} />
  {/if}
</div>
