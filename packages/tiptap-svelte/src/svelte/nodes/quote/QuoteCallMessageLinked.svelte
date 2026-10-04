<script lang="ts">
  import type { QuoteCallMessageSource } from "@reintersect/tiptap/isomorphic";
  import type { CitationDataAdapter } from "#svelte/marks/provenance/types.ts";
  import type { QuoteChromeProps } from "./types";
  import { untrack } from "svelte";
  import QuoteCallMessage from "./QuoteCallMessage.svelte";

  interface Props extends QuoteChromeProps {
    source: QuoteCallMessageSource;
    useCallMessageSource: NonNullable<CitationDataAdapter["useCallMessageSource"]>;
  }

  const { source, useCallMessageSource, ...chrome }: Props = $props();

  const call = untrack(() => useCallMessageSource)(() => source);
</script>

<QuoteCallMessage {source} href={call.current?.href} {...chrome} />
