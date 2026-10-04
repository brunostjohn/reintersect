<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { filePreviewKind } from "@reintersect/ui/file-preview";
  import { FilePreviewGalleryAdapter } from "#svelte/nodes/file/filePreviewGallery.ts";
  import { fileUrls } from "#svelte/nodes/file/utils.ts";
  import { useImageGallery } from "#svelte/nodes/image/gallery/context.svelte.ts";
  import { useMediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import InteractiveFile from "./InteractiveFile.svelte";
  import StaticFile from "./StaticFile.svelte";

  type Props = Omit<ComponentProps<typeof InteractiveFile>, "urls" | "previewGallery" | "live">;

  const props: Props = $props();

  const interactive = useRichContentInteractive();
  const gallery = useImageGallery();
  const media = useMediaAdapter();
  const previewGallery = gallery && new FilePreviewGalleryAdapter(gallery);

  const kind = $derived(filePreviewKind({ fileName: props.title, mimeType: props.type ?? "" }));
  const urls = $derived(
    fileUrls({ id: props.id, title: props.title, file: props.file, kind, media }),
  );
</script>

{#if interactive.current}
  <InteractiveFile {...props} {urls} {previewGallery} live={interactive.current} />
{:else}
  <StaticFile {...props} {urls} />
{/if}
