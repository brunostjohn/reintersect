<script lang="ts">
  import type { Snippet } from "svelte";
  import {
    decodeQuoteAttrs,
    quoteSourceHash,
    quoteSourceLabel,
  } from "@reintersect/tiptap/isomorphic";
  import { Either } from "effect";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import QuoteInteractive from "./QuoteInteractive.svelte";
  import QuoteStatic from "./QuoteStatic.svelte";
  import QuoteVideo from "./QuoteVideo.svelte";

  interface Props {
    attrs: Record<string, unknown>;
    children?: Snippet;
  }

  const { attrs, children }: Props = $props();

  const interactive = useRichContentInteractive();

  const quote = $derived(Either.getOrNull(decodeQuoteAttrs(attrs)));
  const videoSource = $derived(quote?.source.kind === "video" ? quote.source : null);
  const conversationSource = $derived(quote?.source.kind === "video" ? null : quote?.source);
</script>

{#if videoSource}
  <QuoteVideo source={videoSource} interactive={interactive.current} {children} />
{:else if interactive.current && quote && conversationSource}
  <QuoteInteractive source={conversationSource} anchor={quote.anchor} {children} />
{:else}
  <QuoteStatic
    {children}
    href={quote ? quoteSourceHash(quote.source) : undefined}
    sourceLabel={quote ? quoteSourceLabel(quote.source) : undefined}
  />
{/if}
