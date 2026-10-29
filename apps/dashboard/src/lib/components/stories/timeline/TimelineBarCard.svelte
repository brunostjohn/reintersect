<script module lang="ts">
  export const TIMELINE_CARD_SOURCES_CAP = 50;

  const CARD_CLASS =
    "w-[296px] max-w-[calc(100vw-2rem)] rounded-xl border border-card-foreground/15 bg-primary-foreground text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75";
</script>

<script lang="ts">
  import type { StoryPageRow } from "@reintersect/zero";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { queries } from "@reintersect/zero";
  import MachineText from "$lib/components/circleChat/primitives/MachineText.svelte";
  import { MACHINE_TITLE_TONE } from "$lib/components/circleChat/primitives/viewControls";
  import { useZeroQuery } from "$lib/components/zero";
  import { storyPhaseLine, storyTitle } from "./timelineText";

  interface Props {
    story: StoryPageRow;
    open?: boolean;
    class?: string;
  }

  const { story, open = true, class: className }: Props = $props();

  const sources = useZeroQuery(
    () =>
      open
        ? queries.stories.sources({
            storyId: story.id,
            dir: "backward",
            limit: TIMELINE_CARD_SOURCES_CAP + 1,
            start: null,
          })
        : undefined,
    { ttl: "1m" },
  );

  const count = $derived((sources.current ?? []).length);
  const known = $derived(sources.complete || count > TIMELINE_CARD_SOURCES_CAP);

  const sourcesLine = (total: number) => {
    if (total === 0) return m.stories_timeline_card_sources_none();
    if (total > TIMELINE_CARD_SOURCES_CAP) {
      return m.stories_timeline_card_sources_capped({ count: TIMELINE_CARD_SOURCES_CAP });
    }

    return m.stories_timeline_card_sources({ count: total });
  };
</script>

<div
  aria-hidden="true"
  class={cn(
    CARD_CLASS,
    "pointer-events-none transition-opacity duration-150 ease-out motion-reduce:transition-none",
    open ? "opacity-100" : "opacity-0",
    className,
  )}
  data-timeline-card={story.id}
>
  <div class="flex flex-col gap-2 p-3">
    <p class="flex min-w-0 items-center gap-1.5 text-[13px] font-medium leading-5 text-foreground">
      {#if story.emoji}
        <span class="shrink-0 text-[15px] leading-none">{story.emoji}</span>
      {/if}
      <span class={cn("min-w-0 truncate", story.titleSource === "machine" && MACHINE_TITLE_TONE)}>
        {storyTitle(story.title)}
      </span>
    </p>

    <p class="text-xs font-medium leading-4 text-foreground/80">{storyPhaseLine(story)}</p>

    {#if story.whereStands}
      <MachineText wrap announce={false} class="line-clamp-3 text-[13px] leading-[1.45]">
        {story.whereStands}
      </MachineText>
    {/if}

    <p
      class="flex h-4 items-center text-[11px] font-medium leading-4 tabular-nums text-muted-foreground"
    >
      {#if known}
        <span class="timeline-card-count">{sourcesLine(count)}</span>
      {/if}
    </p>
  </div>
</div>

<style>
  .timeline-card-count {
    animation: timeline-card-count-in 150ms ease-out both;
  }

  @keyframes timeline-card-count-in {
    from {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .timeline-card-count {
      animation: none;
    }
  }
</style>
