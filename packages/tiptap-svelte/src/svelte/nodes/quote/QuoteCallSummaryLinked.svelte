<script lang="ts">
  import type { QuoteCallSummarySource } from "@reintersect/tiptap/isomorphic";
  import type { QuoteChromeProps } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { quoteSourceHash } from "@reintersect/tiptap/isomorphic";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "@reintersect/zero-svelte";
  import { callSummaryQuoteDrifted } from "./callSummaryDrift";
  import QuoteCallSummaryFrame from "./QuoteCallSummaryFrame.svelte";

  interface Props extends QuoteChromeProps {
    source: QuoteCallSummarySource;
    lines: ReadonlyArray<string>;
  }

  const { source, lines, ...chrome }: Props = $props();

  const call = useZeroQuery(() => queries.calls.reference({ callId: source.id }));

  const title = $derived(call.current?.title?.trim() || undefined);
  const drifted = $derived(
    callSummaryQuoteDrifted({ summary: call.current?.summary, target: source.target, lines }),
  );
</script>

<QuoteCallSummaryFrame
  {title}
  href={quoteSourceHash(source)}
  note={drifted ? m.editor_quote_call_summary_updated() : null}
  {...chrome}
/>
