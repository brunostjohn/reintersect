<script lang="ts">
  import type { Snippet } from "svelte";
  import { decodeQuoteAttrs } from "@reintersect/tiptap/isomorphic";
  import { Either } from "effect";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import QuoteCall from "./QuoteCall.svelte";
  import QuoteCallMessage from "./QuoteCallMessage.svelte";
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
  const source = $derived(quote?.source);
  const videoSource = $derived(source?.kind === "video" ? source : null);
  const callSource = $derived(source?.kind === "call" ? source : null);
  const callMessageSource = $derived(source?.kind === "callMessage" ? source : null);
  const conversationSource = $derived(
    source?.kind === "post" || source?.kind === "reply" ? source : null,
  );
</script>

{#if videoSource}
  <QuoteVideo source={videoSource} interactive={interactive.current} {children} />
{:else if callSource}
  <QuoteCall source={callSource} linked={interactive.current} {children} />
{:else if callMessageSource}
  <QuoteCallMessage source={callMessageSource} linked={interactive.current} {children} />
{:else if quote && conversationSource}
  <QuoteInteractive
    source={conversationSource}
    anchor={quote.anchor}
    interactive={interactive.current}
    {children}
  />
{:else}
  <QuoteStatic {children} />
{/if}
