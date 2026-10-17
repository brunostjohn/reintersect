<script lang="ts">
  import type { PaneDecision } from "./paneRows";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import Gavel from "@lucide/svelte/icons/gavel";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    decision: PaneDecision;
    label: string;
    onjump: (() => void) | null;
    class?: string;
  }

  const { decision, label, onjump, class: className }: Props = $props();

  const baseClass = $derived(
    cn(
      "group -ms-1.5 flex h-7 min-w-0 items-center gap-1.5 rounded-md px-1.5 text-start text-[13px] leading-5",
      className,
    ),
  );
</script>

{#snippet body()}
  <Gavel class="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
  <span
    class="max-w-48 shrink-0 truncate text-foreground/80 transition-colors group-hover:text-foreground"
    title={label}
  >
    {label}
  </span>
  <span class="shrink-0 text-muted-foreground/60" aria-hidden="true">·</span>
  <span class="min-w-0 truncate text-muted-foreground">{decision.title}</span>
{/snippet}

{#if onjump}
  <button
    type="button"
    class={cn(
      baseClass,
      "transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    )}
    onclick={onjump}
    data-circle-pane-decision=""
  >
    {@render body()}
    <ChevronRight
      class="size-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
      aria-hidden="true"
    />
  </button>
{:else}
  <span class={baseClass} data-circle-pane-decision="">{@render body()}</span>
{/if}
