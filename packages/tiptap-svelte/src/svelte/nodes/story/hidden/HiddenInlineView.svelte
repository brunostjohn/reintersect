<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import HiddenInlineNode from "./HiddenInlineNode.svelte";

  const _props: NodeViewProps = $props();
</script>

<NodeViewWrapper as="span" contenteditable={false} aria-hidden="true">
  <HiddenInlineNode />
</NodeViewWrapper>
