<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import HiddenBlockNode from "./HiddenBlockNode.svelte";

  const _props: NodeViewProps = $props();
</script>

<NodeViewWrapper contenteditable={false} aria-hidden="true">
  <HiddenBlockNode />
</NodeViewWrapper>
