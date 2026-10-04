<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { Snippet } from "svelte";
  import {
    callSummaryQuoteLines,
    decodeQuoteAttrs,
    quoteSourceHash,
    quoteSourceLabel,
  } from "@reintersect/tiptap/isomorphic";
  import { Either, Option, pipe } from "effect";
  import { useCitationDataAdapter } from "#svelte/marks/provenance/citationAdapter.ts";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import QuoteCall from "./QuoteCall.svelte";
  import QuoteCallMessage from "./QuoteCallMessage.svelte";
  import QuoteCallMessageLinked from "./QuoteCallMessageLinked.svelte";
  import QuoteCallSummary from "./QuoteCallSummary.svelte";
  import QuoteInteractive from "./QuoteInteractive.svelte";
  import QuoteStatic from "./QuoteStatic.svelte";
  import QuoteVideo from "./QuoteVideo.svelte";

  interface Props {
    attrs: Record<string, unknown>;
    node?: JSONContent;
    children?: Snippet;
  }

  const { attrs, node, children }: Props = $props();

  const interactive = useRichContentInteractive();
  const data = useCitationDataAdapter();

  const quote = $derived(Either.getOrNull(decodeQuoteAttrs(attrs)));
  const source = $derived(quote?.source);
  const videoSource = $derived(source?.kind === "video" ? source : null);
  const callSource = $derived(source?.kind === "call" ? source : null);
  const callMessageSource = $derived(source?.kind === "callMessage" ? source : null);
  const callSummarySource = $derived(source?.kind === "callSummary" ? source : null);
  const conversationSource = $derived(
    source?.kind === "post" || source?.kind === "reply" ? source : null,
  );
  const callSummaryLines = $derived(
    pipe(
      Option.fromNullable(node),
      Option.flatMap(callSummaryQuoteLines),
      Option.getOrElse(() => []),
    ),
  );
  const callQuotesLinked = $derived(interactive.current && data?.useCallQuoteSource !== undefined);
  const useCallMessageSource = $derived(
    interactive.current ? data?.useCallMessageSource : undefined,
  );
</script>

{#if videoSource}
  <QuoteVideo source={videoSource} interactive={interactive.current} {children} />
{:else if callSource}
  <QuoteCall source={callSource} data={interactive.current ? data : undefined} {children} />
{:else if callMessageSource && useCallMessageSource}
  <QuoteCallMessageLinked source={callMessageSource} {useCallMessageSource} {children} />
{:else if callMessageSource}
  <QuoteCallMessage
    source={callMessageSource}
    href={callQuotesLinked ? quoteSourceHash(callMessageSource) : undefined}
    {children}
  />
{:else if callSummarySource}
  <QuoteCallSummary
    source={callSummarySource}
    useCallSummarySource={interactive.current ? data?.useCallSummarySource : undefined}
    lines={callSummaryLines}
    {children}
  />
{:else if data && quote && conversationSource}
  <QuoteInteractive
    {data}
    source={conversationSource}
    anchor={quote.anchor}
    interactive={interactive.current}
    {children}
  />
{:else}
  <QuoteStatic
    {children}
    href={quote ? quoteSourceHash(quote.source) : undefined}
    sourceLabel={quote ? quoteSourceLabel(quote.source) : undefined}
  />
{/if}
