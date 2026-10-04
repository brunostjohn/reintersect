<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import { filePreviewKind } from "@reintersect/ui/file-preview";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import { FilePreviewGalleryAdapter } from "#svelte/nodes/file/filePreviewGallery.ts";
  import { fileUrls } from "#svelte/nodes/file/utils.ts";
  import { useImageGallery } from "#svelte/nodes/image/gallery/context.svelte.ts";
  import { useMediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
  import InteractiveFile from "./InteractiveFile.svelte";

  const { editor, node, selected }: NodeViewProps = $props();

  const gallery = useImageGallery();
  const media = useMediaAdapter();
  const previewGallery = gallery && new FilePreviewGalleryAdapter(gallery);

  const { id, title, size, type, file, pages, preview } = $derived(node.attrs) as {
    id: string;
    title: string;
    size: number;
    type: string;
    file?: string;
    pages?: number | null;
    preview?: string | null;
  };

  const kind = $derived(filePreviewKind({ fileName: title, mimeType: type ?? "" }));
  const urls = $derived(fileUrls({ id, title, file, kind, media }));
</script>

<NodeViewWrapper data-drag-handle class="relative w-full leading-none">
  <InteractiveFile
    {id}
    {title}
    {size}
    {type}
    {file}
    {pages}
    {preview}
    {selected}
    {urls}
    {previewGallery}
    source="editor"
    editable={editor.isEditable}
  />
</NodeViewWrapper>
