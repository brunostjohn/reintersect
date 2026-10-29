<script module lang="ts">
  const DECIDED_ON = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
</script>

<script lang="ts">
  import type { PublicStoryDecisionsWire } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { PhaseGlyph } from "@reintersect/ui/phaseGlyph";
  import { PUBLIC_STORY_LABEL_CLASS } from "./storyBlocks";

  interface Props {
    items: PublicStoryDecisionsWire["items"];
  }

  const { items }: Props = $props();
</script>

<section class="flex min-w-0 flex-col gap-3" data-testid="public-story-decisions">
  <h2 class={PUBLIC_STORY_LABEL_CLASS}>{m.stories_document_live_decisions_title()}</h2>
  <ul class="flex min-w-0 flex-col gap-4">
    {#each items as item (item.id)}
      {@const summary = item.summary?.trim() ?? ""}
      <li
        class="grid min-w-0 grid-cols-[0.875rem_minmax(0,1fr)] gap-x-2 gap-y-1"
        data-testid="public-story-decision"
      >
        <PhaseGlyph phase="decided" class="mt-[5px]" />
        <p
          class="text-pretty text-sm font-medium leading-6 text-foreground [overflow-wrap:anywhere]"
        >
          {item.title}
        </p>
        {#if summary}
          <p class="col-start-2 max-w-prose text-pretty text-sm leading-6 text-muted-foreground">
            {summary}
          </p>
        {/if}
        <p
          class="col-start-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] leading-5 text-muted-foreground"
        >
          <time datetime={item.decidedAt}>
            {m.public_links_viewer_decided_on({ date: DECIDED_ON.format(Date.parse(item.decidedAt)) })}
          </time>
          {#if item.circle !== null}
            <span class="text-muted-foreground/60" aria-hidden="true">·</span>
            <span class="min-w-0 [overflow-wrap:anywhere]">
              {#if item.circle.emoji}
                <span aria-hidden="true">{item.circle.emoji}</span>
              {/if}
              {item.circle.name}
            </span>
          {/if}
        </p>
      </li>
    {/each}
  </ul>
</section>
