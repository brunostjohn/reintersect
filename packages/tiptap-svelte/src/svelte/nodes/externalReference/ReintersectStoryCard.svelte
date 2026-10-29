<script lang="ts">
  import type { ReintersectStoryData } from "./types";
  import BookOpenText from "@lucide/svelte/icons/book-open-text";
  import { m } from "@reintersect/copy/messages";
  import { useTimestamp } from "@reintersect/ui/useTimestamp";
  import { Option } from "effect";
  import { MentionCardSkeleton } from "#svelte/nodes/mention/cards/index.ts";
  import ReintersectStoryPhase from "./ReintersectStoryPhase.svelte";
  import { storyLifecycleOf } from "./storyReference";
  import { useStoryPhase } from "./useStoryPhase.svelte.ts";
  import { REFERENCE_PILL_CLASS } from "./visual";

  interface Props {
    story: ReintersectStoryData;
    title: string;
  }

  const { story, title }: Props = $props();

  const phase = useStoryPhase(() => story);
  const whereStands = $derived(story.whereStands?.trim() ?? "");
  const lifecycle = $derived(Option.getOrUndefined(storyLifecycleOf(story)));
  const lastActivity = useTimestamp(() => ({ time: new Date(story.lastActivityAt), live: false }));
</script>

{#if phase.settled && phase.label}
  <div class="flex min-w-0 flex-col gap-2 px-4 pb-3.5 pt-3.5" data-reintersect-story={story.id}>
    <p class="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      <BookOpenText class="size-3.5 shrink-0" aria-hidden="true" />
      <span class="shrink-0 font-medium">{m.editor_references_story_kind()}</span>
    </p>
    <a
      href={story.href}
      class="-mx-1.5 -my-1 block rounded-md px-1.5 py-1 no-underline transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
    >
      <p class="line-clamp-2 text-[15px] font-medium leading-[1.3] text-foreground">{title}</p>
    </a>
    <p
      class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums text-muted-foreground"
    >
      {#if lifecycle}
        <span class={REFERENCE_PILL_CLASS} data-story-lifecycle={lifecycle}
          >{m.editor_references_story_lifecycle({ state: lifecycle })}</span
        >
      {:else}
        <ReintersectStoryPhase
          phase={story.phase}
          label={phase.label}
          lead={phase.lead}
          emphasized={phase.emphasized}
        />
      {/if}
      <span class="select-none" aria-hidden="true">·</span>
      <span class="whitespace-nowrap">{lastActivity.time}</span>
    </p>
    {#if whereStands}
      <p class="line-clamp-3 break-words text-[13px] leading-[1.5] text-muted-foreground">
        {whereStands}
      </p>
    {/if}
  </div>
{:else}
  <MentionCardSkeleton />
{/if}
