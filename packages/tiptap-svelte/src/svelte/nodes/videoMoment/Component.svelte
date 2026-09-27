<script lang="ts">
  import type { VideoMomentAttrs } from "@reintersect/tiptap/isomorphic";
  import type { NodeViewProps } from "@tiptap/core";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import VideoMomentChip from "./VideoMomentChip.svelte";

  const { editor, node, selected, getPos }: NodeViewProps = $props();

  const attrs = $derived(node.attrs as VideoMomentAttrs);

  const selectNode = () => {
    const position = getPos();
    if (typeof position !== "number") return;

    editor.chain().focus().setNodeSelection(position).run();
  };
</script>

<NodeViewWrapper as="span" class="inline">
  <VideoMomentChip
    assetId={attrs.assetId}
    timeMs={attrs.timeMs}
    label={attrs.label}
    {selected}
    onPlayerMissing={editor.isEditable ? selectNode : undefined}
    class="select-none"
  />
</NodeViewWrapper>
