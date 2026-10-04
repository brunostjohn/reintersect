<script lang="ts">
  import type { QuoteCallSummarySource } from "@reintersect/tiptap/isomorphic";
  import type { CitationDataAdapter } from "#svelte/marks/provenance/types.ts";
  import type { QuoteChromeProps } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { untrack } from "svelte";
  import { callSummaryQuoteDrifted } from "./callSummaryDrift";
  import QuoteCallSummaryFrame from "./QuoteCallSummaryFrame.svelte";

  interface Props extends QuoteChromeProps {
    source: QuoteCallSummarySource;
    useCallSummarySource: NonNullable<CitationDataAdapter["useCallSummarySource"]>;
    lines: ReadonlyArray<string>;
  }

  const { source, useCallSummarySource, lines, ...chrome }: Props = $props();

  const call = untrack(() => useCallSummarySource)(() => source);

  const drifted = $derived(
    callSummaryQuoteDrifted({ summary: call.current?.summary, target: source.target, lines }),
  );
  const href = $derived(call.current?.href ?? undefined);
</script>

<QuoteCallSummaryFrame
  title={call.current?.title}
  {href}
  note={drifted ? m.editor_quote_call_summary_updated() : null}
  {...chrome}
/>
