<script lang="ts">
  import type {
    StoryGuidanceLine as Line,
    StoryGuidanceDraft,
    StoryGuidanceGroup,
    StoryGuidanceNewLine,
    StoryGuidancePerson,
  } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import StoryTypingGate from "$lib/components/stories/document/StoryTypingGate.svelte";
  import StoryGuidanceAdd from "./StoryGuidanceAdd.svelte";
  import StoryGuidanceLine from "./StoryGuidanceLine.svelte";
  import {
    storyGuidanceAddable,
    storyGuidanceAddLimit,
    storyGuidanceEditLimit,
  } from "./storyGuidance";

  interface Props {
    group: StoryGuidanceGroup<Line>;
    labelled: boolean;
    divided: boolean;
    empty: boolean;
    viewerId: string;
    agent: string;
    people: ReadonlyMap<string, StoryGuidancePerson>;
    editingId: string | null;
    adding: boolean;
    draft: StoryGuidanceDraft | null;
    onedit: (guidanceId: string | null) => void;
    onsave: (guidanceId: string, text: string) => void;
    onremove: (guidanceId: string) => void;
    onadding: (adding: boolean) => void;
    onadd: (line: StoryGuidanceNewLine) => void;
  }

  const {
    group,
    labelled,
    divided,
    empty,
    viewerId,
    agent,
    people,
    editingId,
    adding,
    draft,
    onedit,
    onsave,
    onremove,
    onadding,
    onadd,
  }: Props = $props();
</script>

<section
  class={cn("flex flex-col", divided && "mt-3 border-t border-border/70 pt-3")}
  data-story-guidance-group={group.key}
>
  {#if group.gate !== null}
    <div class="mb-1 flex min-w-0">
      <StoryTypingGate gate={group.gate} />
    </div>
  {:else if labelled}
    <p class="m-0 mb-1 text-xs leading-7 text-muted-foreground">
      {m.stories_page_guidance_everyone()}
    </p>
  {/if}

  {#if empty}
    <div class="flex flex-col gap-1 pb-2 pt-1" data-story-guidance-empty="">
      <p class="m-0 text-sm font-medium text-foreground">
        {m.stories_page_guidance_empty_title()}
      </p>
      <p class="m-0 text-pretty text-[13px] leading-5 text-muted-foreground">
        {m.stories_page_guidance_empty_body()}
      </p>
    </div>
  {/if}

  {#if group.lines.length > 0}
    <ul class="m-0 flex list-none flex-col p-0">
      {#each group.lines as line (line.id)}
        <StoryGuidanceLine
          {line}
          limit={storyGuidanceEditLimit({ group, text: line.text })}
          {viewerId}
          {people}
          editing={editingId === line.id}
          onedit={() => onedit(line.id)}
          oncancel={() => onedit(null)}
          onsave={(text) => onsave(line.id, text)}
          onremove={() => onremove(line.id)}
        />
      {/each}
    </ul>
  {/if}

  {#if storyGuidanceAddable(group)}
    <div class="mt-1 flex min-w-0 flex-col">
      <StoryGuidanceAdd
        limit={storyGuidanceAddLimit(group)}
        open={adding}
        {draft}
        {agent}
        onopen={() => onadding(true)}
        oncancel={() => onadding(false)}
        {onadd}
      />
    </div>
  {/if}
</section>
