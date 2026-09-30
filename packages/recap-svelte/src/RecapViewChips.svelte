<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { RecapGlyph, RecapSummaryView, RecapViewChip } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";

  const EDGE_PX = 16;

  const CHIP =
    "relative flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border text-[13px] font-medium transition-colors duration-150 before:absolute before:inset-x-0 before:-inset-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

  interface Props {
    chips: readonly RecapViewChip[];
    view: RecapSummaryView;
    onSelect: (view: RecapSummaryView) => void;
  }

  const { chips, view, onSelect }: Props = $props();

  const revealPressed: Attachment<HTMLDivElement> = (scroller) => {
    const pressed = scroller.querySelector<HTMLElement>(`[data-view="${view}"]`);

    if (pressed === null) return;

    const box = scroller.getBoundingClientRect();
    const target = pressed.getBoundingClientRect();

    if (target.left < box.left) scroller.scrollLeft += target.left - box.left - EDGE_PX;
    else if (target.right > box.right) scroller.scrollLeft += target.right - box.right + EDGE_PX;
  };
</script>

{#snippet chip(
  value: RecapSummaryView,
  label: string,
  Icon: RecapGlyph | null,
  count: number | null,
)}
  {@const on = view === value}
  <button
    type="button"
    data-view={value}
    aria-pressed={on}
    class={cn(
      CHIP,
      Icon ? "pl-2.5 pr-3" : "px-3",
      on
        ? "border-border bg-muted text-foreground"
        : "border-border/70 text-muted-foreground hover:bg-muted/50 hover:text-foreground",
    )}
    onclick={() => onSelect(value)}
  >
    {#if Icon}
      <Icon class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
    {/if}
    {label}
    {#if count !== null}
      <span class="text-xs tabular-nums text-muted-foreground">{count}</span>
    {/if}
  </button>
{/snippet}

<fieldset class="min-w-0">
  <legend class="sr-only">{m.calls_recap_views_label()}</legend>
  <div
    {@attach revealPressed}
    class="-m-1 flex gap-1.5 overflow-x-auto overscroll-x-contain p-1 [scrollbar-width:none] @[36rem]/summary:flex-wrap @[36rem]/summary:gap-y-2 [&::-webkit-scrollbar]:hidden"
  >
    {@render chip("all", m.calls_recap_view_all(), null, null)}
    {#each chips as { view: value, label, icon, count } (value)}
      {@render chip(value, label, icon, count)}
    {/each}
  </div>
</fieldset>
