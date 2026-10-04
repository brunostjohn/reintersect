<script lang="ts">
  import type { QuoteCallSource } from "@reintersect/tiptap/isomorphic";
  import type { CitationDataAdapter } from "#svelte/marks/provenance/types.ts";
  import type { QuoteChromeProps } from "./types";
  import QuoteCallFrame from "./QuoteCallFrame.svelte";
  import QuoteCallLinked from "./QuoteCallLinked.svelte";

  interface Props extends QuoteChromeProps {
    source: QuoteCallSource;
    data?: CitationDataAdapter;
  }

  const { source, data, ...chrome }: Props = $props();

  const useCallQuoteSource = $derived(data?.useCallQuoteSource);
</script>

{#if useCallQuoteSource}
  <QuoteCallLinked {source} {useCallQuoteSource} {...chrome} />
{:else}
  <QuoteCallFrame {source} {...chrome} />
{/if}
