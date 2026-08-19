<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import InteractiveFile from "./InteractiveFile.svelte";

  const { editor, node, selected }: NodeViewProps = $props();

  const { id, title, size, type, file } = $derived(node.attrs) as {
    id: string;
    title: string;
    size: number;
    type: string;
    file?: string;
  };
</script>

<NodeViewWrapper data-drag-handle class="relative w-full max-w-md leading-none">
  <InteractiveFile {id} {title} {size} {type} {file} {selected} editable={editor.isEditable} />
</NodeViewWrapper>
