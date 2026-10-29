<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import MessageRunNode from "./MessageRunNode.svelte";

  const { node }: NodeViewProps = $props();
</script>

<NodeViewWrapper contenteditable={false}>
  <MessageRunNode attrs={node.attrs} />
</NodeViewWrapper>
