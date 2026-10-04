<script lang="ts">
  import type { VideoAttrs } from "@reintersect/tiptap/isomorphic";
  import type { NodeViewProps } from "@tiptap/core";
  import { cn } from "@reintersect/ui/utils";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import VideoAssetPlayer from "./VideoAssetPlayer.svelte";

  const { editor, node, selected, getPos }: NodeViewProps = $props();

  const attrs = $derived(node.attrs as VideoAttrs);

  const selectOutsidePlayer = (event: MouseEvent & { currentTarget: HTMLDivElement }) => {
    if (!editor.isEditable) return;
    if (!(event.target instanceof Element) || event.target.closest("button")) return;
    if (event.currentTarget.querySelector("media-controller")) return;

    const position = getPos();
    if (typeof position !== "number") return;

    editor.chain().focus().setNodeSelection(position).run();
  };

  const remove = () => {
    const position = getPos();
    if (typeof position !== "number") return;

    editor
      .chain()
      .focus()
      .deleteRange({ from: position, to: position + node.nodeSize })
      .run();
  };
</script>

<NodeViewWrapper
  data-drag-handle
  contenteditable="false"
  class="relative my-4 w-full"
  onclick={selectOutsidePlayer}
>
  <div
    data-video-player
    class={cn("rounded-xl transition-shadow", {
      "ring-2 ring-ring ring-offset-2 ring-offset-background": selected,
    })}
  >
    <VideoAssetPlayer
      fileUploadId={attrs.id}
      title={attrs.title}
      size={attrs.size}
      type={attrs.type}
      durationMs={attrs.durationMs}
      aspectRatio={attrs.aspectRatio}
      editable={editor.isEditable}
      onRemove={editor.isEditable ? remove : undefined}
    />
  </div>
</NodeViewWrapper>
