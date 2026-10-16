<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import IntegrationBlockNode from "./IntegrationBlockNode.svelte";

  const { node, editor }: NodeViewProps = $props();
</script>

<NodeViewWrapper contenteditable={false}>
  <IntegrationBlockNode attrs={node.attrs} editing={editor.isEditable} />
</NodeViewWrapper>
