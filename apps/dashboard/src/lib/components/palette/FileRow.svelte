<script lang="ts">
  import type { FileSearchResult, SearchResult } from "$lib/search/types";
  import { formatVideoTimestamp } from "@reintersect/effect/schema";
  import { FileTypeTag } from "@reintersect/ui/file-type-icon";
  import { filePartLabelOf, mimeLabelOf } from "$lib/search/fileLabel";
  import FileThumb from "./FileThumb.svelte";
  import PaletteRow from "./PaletteRow.svelte";
  import SnippetText from "./SnippetText.svelte";

  interface Props {
    result: FileSearchResult;
    onSelect: (result: SearchResult) => void;
  }

  const { result, onSelect }: Props = $props();

  const partLabel = $derived(result.part ? filePartLabelOf(result.part) : undefined);
</script>

<PaletteRow {result} {onSelect}>
  {#snippet leading()}
    <FileThumb
      fileUploadId={result.id}
      fileName={result.title}
      mimeType={result.mimeType}
      assetKind={result.assetKind}
    />
  {/snippet}

  {#snippet title()}
    <span class="flex min-w-0 items-center">
      <span class="truncate">{result.title}</span>
      <FileTypeTag fileName={result.title} mimeType={result.mimeType} class="ml-1.5" />
    </span>
  {/snippet}

  {#snippet context()}
    {#if partLabel}
      <span class="font-medium">{partLabel}</span>
      <span aria-hidden="true">·</span>
    {/if}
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
