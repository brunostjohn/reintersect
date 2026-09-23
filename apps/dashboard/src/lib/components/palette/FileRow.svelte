<script lang="ts">
  import type { FileSearchResult, SearchResult } from "$lib/search/types";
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
    <FileThumb
      fileUploadId={result.id}
      assetKind={result.assetKind}
      thumbnailUrl={result.thumbnailUrl}
    />
  {/snippet}

  {#snippet title()}
    {result.title}
  {/snippet}

  {#snippet context()}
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
