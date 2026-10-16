<script module lang="ts">
  const BUTTON_CLASS =
    "inline-flex size-7 items-center justify-center rounded-md text-tone-neutral transition-colors hover:bg-foreground/[0.06] hover:text-foreground [@media(pointer:coarse)]:size-9";
</script>

<script lang="ts">
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { flushSync } from "svelte";
  import {
    BLOCK_UI_FOCUS_RING_CLASS,
    BLOCK_UI_TYPE,
  } from "#svelte/nodes/blockUi/primitives/visual.ts";

  interface Props {
    page: number;
    pages: number;
    total: number;
    onPage: (page: number) => void;
  }

  const { page, pages, total, onPage }: Props = $props();

  let previous = $state<HTMLButtonElement>();
  let next = $state<HTMLButtonElement>();
  const first = $derived(page === 0);
  const last = $derived(page >= pages - 1);

  const go = (target: number, fallback: HTMLButtonElement | undefined) => {
    onPage(target);

    if (target > 0 && target < pages - 1) return;

    flushSync();
    fallback?.focus();
  };
</script>

<nav
  class={cn("flex min-w-0 items-center justify-between gap-3 tabular-nums", BLOCK_UI_TYPE.meta)}
  aria-label={m.integration_blocks_data_table_pages_label()}
>
  <span class="min-w-0 break-words">{m.integration_blocks_data_table_rows({ count: total })}</span>
  <div class="flex shrink-0 items-center gap-1">
    <span class="me-1" aria-live="polite">
      {m.integration_blocks_data_table_page({ page: page + 1, pages })}
    </span>
    <button
      bind:this={previous}
      type="button"
      class={cn(BUTTON_CLASS, BLOCK_UI_FOCUS_RING_CLASS, first && "invisible")}
      aria-hidden={first ? "true" : undefined}
      aria-label={m.integration_blocks_data_table_previous_page()}
      onclick={() => go(page - 1, next)}
    >
      <ChevronLeft class="size-4" aria-hidden="true" />
    </button>
    <button
      bind:this={next}
      type="button"
      class={cn(BUTTON_CLASS, BLOCK_UI_FOCUS_RING_CLASS, last && "invisible")}
      aria-hidden={last ? "true" : undefined}
      aria-label={m.integration_blocks_data_table_next_page()}
      onclick={() => go(page + 1, previous)}
    >
      <ChevronRight class="size-4" aria-hidden="true" />
    </button>
  </div>
</nav>
