<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import StoryRegionNode from "./StoryRegionNode.svelte";

  const { node }: NodeViewProps = $props();
</script>

<NodeViewWrapper contenteditable={false}>
  <StoryRegionNode kind={node.attrs.kind} />
</NodeViewWrapper>
