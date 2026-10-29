<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import { STORY_BLOCK_ID_ATTR } from "@reintersect/tiptap/isomorphic";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import PrivateSectionNode from "./PrivateSectionNode.svelte";

  const { node }: NodeViewProps = $props();

  const contentHole = { "data-node-view-content": "" };
</script>

<NodeViewWrapper>
  <PrivateSectionNode
    gate={node.attrs.gate}
    blockId={node.attrs[STORY_BLOCK_ID_ATTR]}
    contentAttributes={contentHole}
  />
</NodeViewWrapper>
