<script lang="ts">
  import type { RankedResult, SearchResult } from "$lib/search/types";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { Command, cn } from "@reintersect/ui";
  import { useAgentNoun } from "$lib/preferences";
  import PaletteResultRow from "./PaletteResultRow.svelte";

  interface Props {
    rows: readonly RankedResult[];
    query: string;
    noMatches: boolean;
    unavailable: boolean;
    agentsEnabled: boolean;
    askDisabled: boolean;
    onSelect: (result: SearchResult) => void;
    onPointerMove: () => void;
    class?: string;
  }

  const {
    rows,
    query,
    noMatches,
    unavailable,
    agentsEnabled,
    askDisabled,
    onSelect,
    onPointerMove,
    class: className,
  }: Props = $props();

  const agentNoun = useAgentNoun();
  const hint = $derived(
    agentsEnabled ? `Try a name, title, or ask the ${agentNoun.lower}.` : "Try a name or title.",
  );
</script>

<Command.List
  class={cn("min-h-0 overscroll-contain p-2", className)}
  onpointermovecapture={onPointerMove}
>
  {#if unavailable}
    <div class="flex min-h-14 items-center gap-3 px-3 py-2 text-muted-foreground" role="status">
      <span class="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted">
        <CircleAlert aria-hidden="true" class="size-4" />
      </span>
      <span class="flex min-w-0 flex-col">
        <span class="text-sm font-medium text-foreground">Search is unavailable right now</span>
        <span class="text-xs">Showing matches that are already on this device.</span>
      </span>
    </div>
  {/if}

  {#if noMatches}
    <p class="px-3 py-3 text-sm text-muted-foreground">
      No matches for “<span class="text-foreground">{query}</span>”. {hint}
    </p>
  {/if}

  {#each rows as ranked (ranked.result.key)}
    <PaletteResultRow result={ranked.result} {onSelect} {askDisabled} />
  {/each}
</Command.List>
