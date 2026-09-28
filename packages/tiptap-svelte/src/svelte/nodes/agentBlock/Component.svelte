<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import AgentBlockNode from "./AgentBlockNode.svelte";

  const { node }: NodeViewProps = $props();
</script>

<NodeViewWrapper contenteditable={false}>
  <AgentBlockNode kind={node.attrs.kind} id={node.attrs.id} />
</NodeViewWrapper>
