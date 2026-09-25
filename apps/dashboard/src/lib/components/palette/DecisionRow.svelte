<script lang="ts">
  import type { DecisionSearchResult, SearchResult } from "$lib/search/types";
  import Gavel from "@lucide/svelte/icons/gavel";
  import { m } from "@reintersect/copy/messages";
  import PaletteRow from "./PaletteRow.svelte";
  import SnippetText from "./SnippetText.svelte";

  interface Props {
    result: DecisionSearchResult;
    onSelect: (result: SearchResult) => void;
  }

  const { result, onSelect }: Props = $props();

  const label = $derived(
    result.circleName
      ? m.palette_row_decision_in_circle({ circleName: result.circleName })
      : m.common_labels_decision(),
  );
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
