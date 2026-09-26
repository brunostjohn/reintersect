<script lang="ts">
  import type { LinkSearchResult, SearchResult } from "$lib/search/types";
  import Globe from "@lucide/svelte/icons/globe";
  import { faviconSrc, faviconSrcset } from "@reintersect/tiptap-svelte";
  import PaletteRow from "./PaletteRow.svelte";
  import SnippetText from "./SnippetText.svelte";

  interface Props {
    result: LinkSearchResult;
    onSelect: (result: SearchResult) => void;
  }

  const { result, onSelect }: Props = $props();

  let failedSrc = $state<string | null>(null);
  const src = $derived(result.thumbnailUrl !== failedSrc ? result.thumbnailUrl : undefined);
  const favicon = $derived(
    result.favicon ? { faviconId: result.favicon.id, iconKey: result.favicon.key } : undefined,
  );
  const faviconImage = $derived(favicon ? faviconSrc({ ...favicon, size: 64 }) : undefined);
  const faviconMark = $derived(favicon ? faviconSrc({ ...favicon, size: 32 }) : undefined);
</script>

<PaletteRow {result} {onSelect}>
  {#snippet leading()}
    {#if src}
      <img
        {src}
        alt=""
        loading="lazy"
        decoding="async"
        draggable="false"
        class="size-8 object-cover"
        onerror={() => {
          failedSrc = src;
        }}
      >
    {:else if favicon && faviconImage && faviconImage !== failedSrc}
      <img
        src={faviconImage}
        alt=""
        width="32"
        height="32"
        loading="lazy"
        decoding="async"
        draggable="false"
        class="size-8 object-cover"
        onerror={() => {
          failedSrc = faviconImage ?? null;
        }}
      >
    {:else}
      <Globe aria-hidden="true" />
    {/if}
  {/snippet}

  {#snippet title()}
    {result.title}
  {/snippet}

  {#snippet context()}
    {#if src && favicon && faviconMark && faviconMark !== failedSrc}
      <img
        src={faviconMark}
        srcset={faviconSrcset(favicon)}
        alt=""
        width="14"
        height="14"
        loading="lazy"
        decoding="async"
        draggable="false"
        class="mr-1 inline-block size-3.5 -translate-y-px rounded-[3px] align-middle"
        onerror={() => {
          failedSrc = faviconMark ?? null;
        }}
      >
    {/if}
    {result.siteName}
    {#if result.snippet}
      <span aria-hidden="true">·</span>
      <SnippetText tokens={result.snippet} />
    {:else if result.excerpt}
      <span aria-hidden="true">·</span>
      {result.excerpt}
    {/if}
  {/snippet}
</PaletteRow>
