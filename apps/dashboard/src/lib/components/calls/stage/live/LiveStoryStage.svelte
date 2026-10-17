<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "@reintersect/ui/utils";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import { LIVE_DOCK } from "./liveCard";

  interface Props {
    children: Snippet;
    below?: Snippet;
    class?: string;
  }

  const { children, below, class: className }: Props = $props();

  const PEOPLE = ["Grace Hopper", "Priya from Northwind", "Ada Lovelace", "Alan Turing"];
</script>

<CallStoryFrame class={cn("flex h-dvh flex-col gap-3 p-3 max-md:p-2", className)}>
  <div class="relative min-h-0 flex-1">
    <div class="grid size-full grid-cols-2 gap-2">
      {#each PEOPLE as person (person)}
        <div
          class="flex items-end rounded-xl border border-border/70 bg-muted/50 p-3 text-xs text-muted-foreground"
        >
          {person}
        </div>
      {/each}
    </div>

    <div class={LIVE_DOCK}>{@render children()}</div>
  </div>

  {@render below?.()}
</CallStoryFrame>
