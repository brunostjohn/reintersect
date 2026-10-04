<script lang="ts">
  import type { QuoteCallSource } from "@reintersect/tiptap/isomorphic";
  import type { CitationDataAdapter } from "#svelte/marks/provenance/types.ts";
  import type { QuoteChromeProps } from "./types";
  import { untrack } from "svelte";
  import QuoteCallFrame from "./QuoteCallFrame.svelte";

  interface Props extends QuoteChromeProps {
    source: QuoteCallSource;
    useCallQuoteSource: NonNullable<CitationDataAdapter["useCallQuoteSource"]>;
  }

  const { source, useCallQuoteSource, ...chrome }: Props = $props();

  const call = untrack(() => useCallQuoteSource)(() => source);
</script>

<QuoteCallFrame {source} href={call.current?.href} {...chrome} />
