<script lang="ts">
  import House from "@lucide/svelte/icons/house";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    needsYou: number;
    worthKnowing: number;
    active?: boolean;
  }

  const { needsYou, worthKnowing, active = false }: Props = $props();

  const label = $derived(needsYou > 9 ? m.notifications_lab_badge_cap() : String(needsYou));
</script>

<div
  class={cn(
    "flex h-8 w-full items-center gap-2 rounded-md p-2 text-sm text-sidebar-foreground",
    active && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
  )}
>
  <House class="size-4 shrink-0" aria-hidden="true" />
  <span class="min-w-0 flex-1 truncate">{m.sidebar_nav_home()}</span>
  {#if needsYou > 0}
    <span
      class="flex h-5 min-w-5 items-center justify-center rounded-md px-1 text-xs font-medium tabular-nums"
    >
      <span aria-hidden="true">{label}</span>
      <span class="sr-only">{m.notifications_lab_summary_needs_you({ count: needsYou })}</span>
    </span>
  {:else if worthKnowing > 0}
    <span class="me-1.5 size-2 shrink-0 rounded-full bg-brand-500" aria-hidden="true"></span>
    <span class="sr-only">
      {m.notifications_lab_summary_worth_knowing({ count: worthKnowing })}
    </span>
  {/if}
</div>
