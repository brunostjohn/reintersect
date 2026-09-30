<script lang="ts">
  import type { WebReferenceDetails } from "@reintersect/effect/schema";
  import type { EmbedProvider } from "@reintersect/effect/schema/embeds";
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import type { Snippet } from "svelte";
  import ReferenceBlockFrame from "#svelte/nodes/referenceBlock/ReferenceBlockFrame.svelte";
  import EmbedLinkFallback from "./EmbedLinkFallback.svelte";

  interface Props {
    attrs: ExternalReferenceAttrs;
    details: WebReferenceDetails | undefined;
    provider: EmbedProvider;
    title: string | undefined;
    selected: boolean;
    fallback?: Snippet;
    class?: string;
  }

  const { attrs, details, provider, title, selected, fallback, class: className }: Props = $props();
</script>

{#if details && fallback}
  {@render fallback()}
{:else}
  <ReferenceBlockFrame {attrs} {selected} bare class={className} data-embed={provider}>
    <EmbedLinkFallback {provider} href={attrs.url} {title} />
  </ReferenceBlockFrame>
{/if}
