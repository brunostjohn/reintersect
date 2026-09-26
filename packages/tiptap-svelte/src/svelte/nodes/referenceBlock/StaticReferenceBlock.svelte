<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import { useConnectorReference } from "#svelte/nodes/externalReference/useConnectorReference.svelte.ts";
  import ReferenceBlockContent from "./ReferenceBlockContent.svelte";
  import ReferenceBlockFrame from "./ReferenceBlockFrame.svelte";
  import ReferenceBlockLinkFallback from "./ReferenceBlockLinkFallback.svelte";
  import ReferenceBlockPlaceholder from "./ReferenceBlockPlaceholder.svelte";
  import ReferenceBlockRemoved from "./ReferenceBlockRemoved.svelte";
  import ReferenceBlockSkeleton from "./ReferenceBlockSkeleton.svelte";

  interface Props {
    attrs: ExternalReferenceAttrs;
    class?: string;
  }

  const { attrs, class: className }: Props = $props();

  const reference = useConnectorReference(() => attrs, { interactive: () => false });

  const details = $derived(reference.navigationDetails ?? reference.details);
  const failedCrawl = $derived(details?.provider === "web" && details.crawlStatus === "failed");
  const title = $derived(reference.recordTitle || attrs.title || attrs.identifier);
</script>

<ReferenceBlockFrame {attrs} bare={failedCrawl} class={className}>
  {#if reference.status === "loading"}
    <ReferenceBlockSkeleton />
  {:else if reference.status === "removed"}
    <ReferenceBlockRemoved {attrs} {title} />
  {:else if details?.provider === "web" && details.crawlStatus === "failed"}
    <ReferenceBlockLinkFallback web={details} />
  {:else if reference.status === "ready" && details}
    <div class="px-4 pb-4 pt-3.5">
      <ReferenceBlockContent
        {reference}
        {details}
        editable={false}
        excerpt={undefined}
        now={Date.now()}
      />
    </div>
  {:else}
    <ReferenceBlockPlaceholder {attrs} />
  {/if}
</ReferenceBlockFrame>
