<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { decodeQuoteAttrs } from "@reintersect/tiptap/isomorphic";
  import { Either } from "effect";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import QuoteInteractive from "./QuoteInteractive.svelte";
  import QuoteStatic from "./QuoteStatic.svelte";
  import QuoteVideo from "./QuoteVideo.svelte";

  const { deleteNode, editor, node }: NodeViewProps = $props();

  const dragHandleAttributes = { draggable: true, "data-drag-handle": "" };
  const contentHoleAttributes = { contenteditable: false, "data-node-view-content": "" } as const;

  const quote = $derived(Either.getOrNull(decodeQuoteAttrs(node.attrs)));
  const videoSource = $derived(quote?.source.kind === "video" ? quote.source : null);
  const conversationSource = $derived(quote?.source.kind === "video" ? null : quote?.source);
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
  {:else if quote && conversationSource}
    <QuoteInteractive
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
