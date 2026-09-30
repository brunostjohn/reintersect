<script lang="ts">
  import type { QuoteCallSummarySource } from "@reintersect/tiptap/isomorphic";
  import type { QuoteChromeProps } from "./types";
  import QuoteCallSummaryFrame from "./QuoteCallSummaryFrame.svelte";
  import QuoteCallSummaryLinked from "./QuoteCallSummaryLinked.svelte";

  interface Props extends QuoteChromeProps {
    source: QuoteCallSummarySource;
    linked: boolean;
    lines?: ReadonlyArray<string>;
  }

  const { source, linked, lines = [], ...chrome }: Props = $props();
</script>

{#if linked}
  <QuoteCallSummaryLinked {source} {lines} {...chrome} />
{:else}
  <QuoteCallSummaryFrame {...chrome} />
{/if}
