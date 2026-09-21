<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import type { NodeViewProps } from "@tiptap/core";
  import { cn } from "@reintersect/ui";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import ExternalReferenceNode from "./ExternalReferenceNode.svelte";

  const { node, selected, editor }: NodeViewProps = $props();

  const attrs = $derived(node.attrs as ExternalReferenceAttrs);
</script>

<NodeViewWrapper as="span" class="inline">
  <ExternalReferenceNode
    {...attrs}
    editable={editor.isEditable}
    class={cn("select-none", selected && "ring-2 ring-ring/60")}
  />
</NodeViewWrapper>
