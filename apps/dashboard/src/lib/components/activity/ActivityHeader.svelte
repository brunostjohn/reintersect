<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ActivityFilter } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    filter: ActivityFilter;
    actions?: Snippet;
    onfilter: (filter: ActivityFilter) => void;
  }

  const { filter, actions, onfilter }: Props = $props();

  const unread = $derived(filter === "unread");
</script>

<header class="flex h-12 items-center gap-2" data-activity-list-header="">
  <h1 class="min-w-0 flex-1 truncate text-lg font-semibold leading-7 tracking-tight">
    {m.activity_title()}
  </h1>
  <button
    type="button"
    aria-pressed={unread}
    class={cn(
      "h-7 shrink-0 rounded-full border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      unread
        ? "border-foreground/20 bg-muted text-foreground"
        : "border-border/70 text-muted-foreground hover:bg-muted/50 hover:text-foreground",
    )}
    data-activity-filter="unread"
    onclick={() => onfilter(unread ? "all" : "unread")}
  >
    {m.activity_filter_unread()}
  </button>
  {@render actions?.()}
</header>
