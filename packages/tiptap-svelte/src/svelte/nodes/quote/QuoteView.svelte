<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { decodeQuoteAttrs } from "@reintersect/tiptap/isomorphic";
  import { Either } from "effect";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import { useCitationDataAdapter } from "#svelte/marks/provenance/citationAdapter.ts";
  import QuoteCall from "./QuoteCall.svelte";
  import QuoteCallMessage from "./QuoteCallMessage.svelte";
  import QuoteCallSummary from "./QuoteCallSummary.svelte";
  import QuoteInteractive from "./QuoteInteractive.svelte";
  import QuoteStatic from "./QuoteStatic.svelte";
  import QuoteVideo from "./QuoteVideo.svelte";

  const { deleteNode, editor, node }: NodeViewProps = $props();

  const data = useCitationDataAdapter();

  const dragHandleAttributes = { draggable: true, "data-drag-handle": "" };
  const contentHoleAttributes = { contenteditable: false, "data-node-view-content": "" } as const;

  const quote = $derived(Either.getOrNull(decodeQuoteAttrs(node.attrs)));
  const source = $derived(quote?.source);
  const videoSource = $derived(source?.kind === "video" ? source : null);
  const callSource = $derived(source?.kind === "call" ? source : null);
  const callMessageSource = $derived(source?.kind === "callMessage" ? source : null);
  const callSummarySource = $derived(source?.kind === "callSummary" ? source : null);
  const conversationSource = $derived(
    source?.kind === "post" || source?.kind === "reply" ? source : null,
  );
</script>

{#snippet remove()}
  {#if editor.isEditable}
    <button
      type="button"
      class="rei-quote-remove"
      aria-label={m.editor_quote_remove()}
      onclick={deleteNode}
    >
      <X class="size-3.5" aria-hidden="true" />
    </button>
  {/if}
{/snippet}

<NodeViewWrapper contenteditable="false">
  {#if videoSource}
    <QuoteVideo
      source={videoSource}
      interactive
      actions={remove}
      metaAttributes={dragHandleAttributes}
      bodyAttributes={contentHoleAttributes}
    />
  {:else if callSource}
    <QuoteCall
      source={callSource}
      actions={remove}
      metaAttributes={dragHandleAttributes}
      bodyAttributes={contentHoleAttributes}
    />
  {:else if callMessageSource}
    <QuoteCallMessage
      source={callMessageSource}
      actions={remove}
      metaAttributes={dragHandleAttributes}
      bodyAttributes={contentHoleAttributes}
    />
  {:else if callSummarySource}
    <QuoteCallSummary
      source={callSummarySource}
      actions={remove}
      metaAttributes={dragHandleAttributes}
      bodyAttributes={contentHoleAttributes}
    />
  {:else if data && quote && conversationSource}
    <QuoteInteractive
      {data}
      source={conversationSource}
      anchor={quote.anchor}
      linked={false}
      actions={remove}
      metaAttributes={dragHandleAttributes}
      bodyAttributes={contentHoleAttributes}
    />
  {:else}
    <QuoteStatic
      actions={remove}
      metaAttributes={dragHandleAttributes}
      bodyAttributes={contentHoleAttributes}
    />
  {/if}
</NodeViewWrapper>
