<script lang="ts">
  import type { SavedDraftCircles, SavedDraftRow } from "$lib/components/drafts/draftDisplay";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { Timestamp } from "@reintersect/ui";
  import {
    draftCircle,
    draftDisplayTitle,
    draftPlainBody,
  } from "$lib/components/drafts/draftDisplay";
  import { testIdProps } from "$lib/utils";

  interface Props {
    draft: SavedDraftRow;
    circles: SavedDraftCircles;
    onOpen: () => void;
    onDelete: (displayTitle: string) => void;
  }

  const { draft, circles, onOpen, onDelete }: Props = $props();

  const title = $derived(draftDisplayTitle(draft));
  const excerpt = $derived(draftPlainBody(draft).slice(0, 400));
  const circle = $derived(draftCircle(draft, circles));
</script>

<div class="group relative">
  <button
    type="button"
    {...testIdProps("draftCard")}
    class="relative block w-full cursor-pointer overflow-hidden rounded-xl border border-border/80 bg-card px-6 py-[22px] text-left transition-colors duration-200 hover:border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    onclick={onOpen}
  >
    <div class="flex h-[181px] flex-col">
      <h3
        class="truncate pr-8 text-[19px] font-semibold leading-[1.25] tracking-[-0.02em] text-foreground"
      >
        {title}
      </h3>
      <div class="relative min-h-0 flex-1 overflow-hidden">
        <p class="mt-3 text-justify text-[11.5px] leading-[1.7] text-muted-foreground">
          {excerpt}
        </p>
        <div
          class="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-b from-transparent to-card"
        ></div>
      </div>
      <div class="mt-4 flex shrink-0 items-center gap-2.5">
        {#if circle}
          <span class="text-[13px] leading-none">{circle.emoji}</span>
          <span class="truncate whitespace-nowrap text-xs text-muted-foreground">
            {circle.name}
          </span>
        {:else}
          <span class="text-xs text-muted-foreground/70">{m.composer_drafts_card_no_circle()}</span>
        {/if}
        <Timestamp
          time={draft.updatedAt}
          format="compact"
          size="xs"
          tooltipPrefix={m.composer_drafts_card_last_edited()}
          class="ml-auto cursor-default tabular-nums text-muted-foreground/80"
        />
      </div>
    </div>
  </button>
  <button
    type="button"
    {...testIdProps("deleteDraftButton")}
    class="absolute right-4 top-4 inline-flex size-8 items-center justify-center rounded-full bg-card/90 text-muted-foreground/60 opacity-0 transition-[background-color,color,opacity] duration-150 hover:bg-muted hover:text-destructive-foreground group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    aria-label={m.composer_drafts_delete_draft()}
    title={m.composer_drafts_delete_draft()}
    onclick={() => onDelete(title)}
  >
    <Trash2 class="size-3.5" strokeWidth={2} />
  </button>
</div>
