<script lang="ts">
  import type { WebSearchSource } from "./webSearchSources";
  import { cn } from "@reintersect/ui";
  import { faviconUrl } from "$lib/favicon";
  import {
    SOURCE_CHIP_CLASS,
    SOURCE_CHIP_FAVICON_CLASS,
    WEB_SEARCH_SOURCE_LIMIT,
  } from "./webSearchSources";

  interface Props {
    sources: readonly WebSearchSource[];
  }

  const { sources }: Props = $props();

  const visible = $derived(sources.slice(0, WEB_SEARCH_SOURCE_LIMIT));
  const overflow = $derived(Math.max(0, sources.length - WEB_SEARCH_SOURCE_LIMIT));

  let missingFavicons = $state<string[]>([]);

  const dropFavicon = (hostname: string) => {
    if (!missingFavicons.includes(hostname)) missingFavicons = [...missingFavicons, hostname];
  };
</script>

<div data-web-search-sources class="flex min-w-0 flex-wrap items-center gap-1.5">
  {#each visible as source (source.hostname)}
    <a
      href={source.url}
      target="_blank"
      rel="noopener noreferrer"
      title={source.title ?? source.url}
      class={cn(SOURCE_CHIP_CLASS, "max-w-[14rem]")}
    >
      {#if !missingFavicons.includes(source.hostname)}
        <img
          src={faviconUrl(source.hostname)}
          alt=""
          loading="lazy"
          class={SOURCE_CHIP_FAVICON_CLASS}
          onerror={() => dropFavicon(source.hostname)}
        >
      {/if}
      <span class="min-w-0 truncate">{source.hostname}</span>
    </a>
  {/each}

  {#if overflow > 0}
    <span class={cn(SOURCE_CHIP_CLASS, "tabular-nums")}>+{overflow}</span>
  {/if}
</div>
