<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import { referenceDisplay } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { Option } from "effect";
  import ExternalReferenceNode from "#svelte/nodes/externalReference/ExternalReferenceNode.svelte";
  import { referenceProviders } from "#svelte/nodes/externalReference/providers/index.ts";
  import { useConnectorReference } from "#svelte/nodes/externalReference/useConnectorReference.svelte.ts";
  import { embedTargetOf } from "#svelte/nodes/referenceBlock/embed/frame.ts";
  import ReferenceBlockNode from "#svelte/nodes/referenceBlock/ReferenceBlockNode.svelte";

  interface Props {
    reference: ExternalReferenceAttrs;
  }

  const { reference }: Props = $props();

  const connector = useConnectorReference(() => reference, { interactive: () => false });

  const details = $derived(connector.navigationDetails ?? connector.details);
  const embedded = $derived(Option.isSome(embedTargetOf(reference, details)));
  const crawled = $derived(details?.provider === "web" && details.crawlStatus === "ready");
  const display = $derived(
    referenceDisplay({
      requested: "block",
      hasBlockPreview:
        embedded || crawled || referenceProviders[reference.provider].Block !== undefined,
      ready: embedded || connector.status === "ready",
    }),
  );
</script>

{#if display === "block"}
  <div
    class="notiptap min-w-0 [&_.reference-block]:my-0"
    data-type="uiReference"
    data-display="block"
  >
    <ReferenceBlockNode {...reference} />
  </div>
{:else}
  <span class="notiptap inline-flex max-w-full" data-type="uiReference" data-display="chip">
    <ExternalReferenceNode {...reference} />
  </span>
{/if}
