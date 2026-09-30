<script lang="ts">
  import type { QuoteCallSource } from "@reintersect/tiptap/isomorphic";
  import type { QuoteChromeProps } from "./types";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "@reintersect/zero-svelte";
  import { callQuoteRecapHref } from "./callQuoteLink";
  import QuoteCallFrame from "./QuoteCallFrame.svelte";

  interface Props extends QuoteChromeProps {
    source: QuoteCallSource;
  }

  const { source, ...chrome }: Props = $props();

  const call = useZeroQuery(() => queries.calls.reference({ callId: source.id }));

  const href = $derived(callQuoteRecapHref(call.current, source));
</script>

<QuoteCallFrame {source} {href} {...chrome} />
