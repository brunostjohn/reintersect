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

  interface Props {
    attrs: Record<string, unknown>;
    children?: Snippet;
  }

  const { attrs, children }: Props = $props();

  const interactive = useRichContentInteractive();

  const quote = $derived(Either.getOrNull(decodeQuoteAttrs(attrs)));
</script>

{#if interactive.current && quote}
  <QuoteInteractive source={quote.source} anchor={quote.anchor} {children} />
{:else}
  <QuoteStatic
    {children}
    href={quote ? quoteSourceHash(quote.source) : undefined}
    sourceLabel={quote ? quoteSourceLabel(quote.source) : undefined}
  />
{/if}
