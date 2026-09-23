<script lang="ts">
  import type { DecisionSearchResult, SearchResult } from "$lib/search/types";
  import Gavel from "@lucide/svelte/icons/gavel";
  import PaletteRow from "./PaletteRow.svelte";
  import SnippetText from "./SnippetText.svelte";

  interface Props {
    result: DecisionSearchResult;
    onSelect: (result: SearchResult) => void;
  }

  const { result, onSelect }: Props = $props();

  const label = $derived(result.circleName ? `Decision in ${result.circleName}` : "Decision");
</script>

<PaletteRow {result} {onSelect}>
  {#snippet leading()}
    <Gavel aria-hidden="true" />
  {/snippet}

  {#snippet title()}
    {result.title}
  {/snippet}

  {#snippet context()}
    {label}
    {#if result.snippet}
      <span aria-hidden="true">·</span>
      <SnippetText tokens={result.snippet} />
    {/if}
  {/snippet}
</PaletteRow>
