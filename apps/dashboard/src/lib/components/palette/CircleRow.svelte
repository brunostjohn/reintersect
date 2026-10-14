<script lang="ts">
  import type { CircleSearchResult, SearchResult } from "$lib/search/types";
  import { m } from "@reintersect/copy/messages";
  import CircleHoverCardHost from "$lib/components/circleAbout/CircleHoverCardHost.svelte";
  import { CircleHover } from "$lib/components/circleAbout/circleHover.svelte";
  import PaletteRow from "./PaletteRow.svelte";
  import SnippetText from "./SnippetText.svelte";

  interface Props {
    result: CircleSearchResult;
    onSelect: (result: SearchResult) => void;
  }

  const { result, onSelect }: Props = $props();

  const circleHover = new CircleHover();
</script>

<PaletteRow {result} {onSelect} {@attach circleHover.attach}>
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
      {result.context || m.common_labels_circle()}
    {/if}
  {/snippet}
</PaletteRow>

<CircleHoverCardHost slug={result.slug} {circleHover} />
