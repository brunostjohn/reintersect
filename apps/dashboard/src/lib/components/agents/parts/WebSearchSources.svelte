<script lang="ts">
  import type { WebSearchSource } from "./webSearchSources";
  import { parseReferenceUrl } from "@reintersect/tiptap/isomorphic";
  import { REFERENCE_CHIP_COMPACT_CLASS, ReferenceChip } from "@reintersect/tiptap-svelte";
  import { cn } from "@reintersect/ui/utils";
  import { Array, Option } from "effect";
  import { analytics } from "$lib/analytics";
  import { WEB_SEARCH_SOURCE_LIMIT } from "./webSearchSources";

  interface Props {
    sources: readonly WebSearchSource[];
  }

  const { sources }: Props = $props();

  const chips = $derived(
    Array.filterMap(sources, (source) =>
      Option.map(
        Option.fromNullable(parseReferenceUrl(source.url, { appOrigins: [] })),
        (attrs) => ({ source, attrs }),
      ),
    ),
  );
  const visible = $derived(Array.take(chips, WEB_SEARCH_SOURCE_LIMIT));
  const overflow = $derived(Math.max(0, chips.length - WEB_SEARCH_SOURCE_LIMIT));
</script>

<div data-web-search-sources class="flex min-w-0 flex-wrap items-center gap-1.5">
  {#each visible as { source, attrs } (source.url)}
    <ReferenceChip
      {attrs}
      size="compact"
      fallback={{
        title: source.title ?? source.hostname,
        siteName: source.hostname,
        publishedAt: source.publishedDate,
      }}
      onOpen={() =>
        analytics.capture("reference_preview_opened", {
          provider: attrs.provider,
          opened_from: "web_search",
        })}
    />
  {/each}

  {#if overflow > 0}
    <span
      class={cn(REFERENCE_CHIP_COMPACT_CLASS, "text-muted-foreground tabular-nums hover:bg-muted/60")}
      >+{overflow}</span
    >
  {/if}
</div>
