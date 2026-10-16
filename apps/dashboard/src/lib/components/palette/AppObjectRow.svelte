<script lang="ts">
  import type { AppObjectSearchResult, SearchResult } from "$lib/search/types";
  import { AppLogo } from "$lib/components/apps";
  import PaletteRow from "./PaletteRow.svelte";
  import SnippetText from "./SnippetText.svelte";

  interface Props {
    result: AppObjectSearchResult;
    onSelect: (result: SearchResult) => void;
  }

  const { result, onSelect }: Props = $props();
</script>

<PaletteRow {result} {onSelect} framed={false}>
  {#snippet leading()}
    <AppLogo appId={result.appId} name={result.appName} iconAssetId={result.appIconAssetId} />
  {/snippet}

  {#snippet title()}
    {result.title}
  {/snippet}

  {#snippet context()}
    {result.appName}
    {#if result.snippet}
      <span aria-hidden="true">·</span>
      <SnippetText tokens={result.snippet} />
    {:else if result.subtitle}
      <span aria-hidden="true">·</span>
      {result.subtitle}
    {/if}
  {/snippet}
</PaletteRow>
