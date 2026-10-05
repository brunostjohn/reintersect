<script lang="ts">
  import type { RankedResult, SearchCategory, SearchResult } from "$lib/search/types";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Command, cn } from "@reintersect/ui";
  import { useAgentNoun } from "$lib/preferences";
  import PaletteResultRow from "./PaletteResultRow.svelte";

  interface Props {
    rows: readonly RankedResult[];
    query: string;
    category: SearchCategory;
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
    category,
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
    agentsEnabled
      ? m.palette_results_hint_with_agent({ noun: agentNoun.lower })
      : m.palette_results_hint(),
  );
  const noMatchesCopy = $derived(
    category === "calls"
      ? {
          prefix: m.palette_results_no_calls_prefix(),
          suffix: m.palette_results_no_calls_suffix(),
        }
      : {
          prefix: m.palette_results_no_matches_prefix(),
          suffix: m.palette_results_no_matches_suffix(),
        },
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
        <span class="text-sm font-medium text-foreground">
          {m.palette_results_unavailable_title()}
        </span>
        <span class="text-xs">{m.palette_results_unavailable_description()}</span>
      </span>
    </div>
  {/if}

  {#if noMatches}
    <!-- biome-ignore format: a line break here renders a visible space around the quoted query -->
    <p class="px-3 py-3 text-sm text-muted-foreground">
      {#if query.length === 0}
        {m.common_feedback_no_results_plain()}
      {:else}
        {noMatchesCopy.prefix}<span class="text-foreground">{query}</span>{noMatchesCopy.suffix} {hint}
      {/if}
    </p>
  {/if}

  {#each rows as ranked (ranked.result.key)}
    <PaletteResultRow result={ranked.result} {onSelect} {askDisabled} />
  {/each}
</Command.List>
