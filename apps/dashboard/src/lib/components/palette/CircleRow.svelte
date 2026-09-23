<script lang="ts">
  import type { CircleSearchResult, SearchResult } from "$lib/search/types";
  import PaletteRow from "./PaletteRow.svelte";
  import SnippetText from "./SnippetText.svelte";

  interface Props {
    result: CircleSearchResult;
    onSelect: (result: SearchResult) => void;
  }

  const { result, onSelect }: Props = $props();
</script>

<PaletteRow {result} {onSelect}>
  {#snippet leading()}
    <span aria-hidden="true" class="text-base leading-none">{result.emoji ?? "#"}</span>
  {/snippet}

  {#snippet title()}
    {result.title}
  {/snippet}

  {#snippet context()}
    {#if result.snippet}
      <SnippetText tokens={result.snippet} />
    {:else}
      {result.context || "Circle"}
    {/if}
  {/snippet}
</PaletteRow>
