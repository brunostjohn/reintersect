<script lang="ts">
  import type { FileSearchResult, SearchResult } from "$lib/search/types";
  import { formatVideoTimestamp } from "@reintersect/effect/schema";
  import { mimeLabelOf } from "$lib/search/fileLabel";
  import FileThumb from "./FileThumb.svelte";
  import PaletteRow from "./PaletteRow.svelte";
  import SnippetText from "./SnippetText.svelte";

  interface Props {
    result: FileSearchResult;
    onSelect: (result: SearchResult) => void;
  }

  const { result, onSelect }: Props = $props();
</script>

<PaletteRow {result} {onSelect}>
  {#snippet leading()}
    <FileThumb fileUploadId={result.id} assetKind={result.assetKind} />
  {/snippet}

  {#snippet title()}
    {result.title}
  {/snippet}

  {#snippet context()}
    {#if result.durationMs !== undefined}
      <span class="tabular-nums">{formatVideoTimestamp(result.durationMs)}</span>
      <span aria-hidden="true">·</span>
    {/if}
    {#if result.snippet}
      <SnippetText tokens={result.snippet} />
    {:else}
      {result.caption || mimeLabelOf(result.mimeType)}
    {/if}
    {#if result.context}
      <span aria-hidden="true">·</span>
      {result.context}
    {/if}
  {/snippet}
</PaletteRow>
