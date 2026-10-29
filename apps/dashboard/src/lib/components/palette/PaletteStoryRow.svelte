<script lang="ts">
  import type { SearchResult, StorySearchResult } from "$lib/search/types";
  import BookOpenText from "@lucide/svelte/icons/book-open-text";
  import Lock from "@lucide/svelte/icons/lock";
  import PaletteRow from "./PaletteRow.svelte";
  import SnippetText from "./SnippetText.svelte";

  interface Props {
    result: StorySearchResult;
    onSelect: (result: SearchResult) => void;
  }

  const { result, onSelect }: Props = $props();
</script>

<PaletteRow {result} {onSelect} framed={false}>
  {#snippet leading()}
    {#if result.emoji}
      <span aria-hidden="true" class="text-base leading-none">{result.emoji}</span>
    {:else}
      <BookOpenText aria-hidden="true" />
    {/if}
  {/snippet}

  {#snippet title()}
    <span class="flex min-w-0 items-center gap-1">
      <span class="min-w-0 truncate">{result.title}</span>
      {#if result.lockLabel}
        <Lock aria-hidden="true" class="!size-3 shrink-0 text-muted-foreground/70" />
        <span class="sr-only">{result.lockLabel}</span>
      {/if}
    </span>
  {/snippet}

  {#snippet context()}
    {result.context}
    {#if result.snippet}
      <span aria-hidden="true">·</span>
      <SnippetText tokens={result.snippet} />
    {/if}
  {/snippet}
</PaletteRow>
