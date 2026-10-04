<script lang="ts">
  import type { QuoteCallSummarySource } from "@reintersect/tiptap/isomorphic";
  import type { CitationDataAdapter } from "#svelte/marks/provenance/types.ts";
  import type { QuoteChromeProps } from "./types";
  import QuoteCallSummaryFrame from "./QuoteCallSummaryFrame.svelte";
  import QuoteCallSummaryLinked from "./QuoteCallSummaryLinked.svelte";

  interface Props extends QuoteChromeProps {
    source: QuoteCallSummarySource;
    useCallSummarySource?: CitationDataAdapter["useCallSummarySource"];
    lines?: ReadonlyArray<string>;
  }

  const { source, useCallSummarySource, lines = [], ...chrome }: Props = $props();
</script>

{#if useCallSummarySource}
  <QuoteCallSummaryLinked {source} {useCallSummarySource} {lines} {...chrome} />
{:else}
  <QuoteCallSummaryFrame {...chrome} />
{/if}
