<script lang="ts">
  import type { GalleryDocumentMeta, ImageGallerySource } from "@reintersect/ui/image-gallery";
  import type { UploadProviderContext } from "#svelte/nodes/file/uploadProviderContext.ts";
  import type { GalleryItem } from "./types.ts";
  import Download from "@lucide/svelte/icons/download";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { getFilePreviewAnalytics, reportFilePreviewOutcome } from "@reintersect/ui/file-preview";
  import {
    GalleryOpenOriginal,
    getImageGalleryAnalytics,
    reportImageGalleryOutcome,
  } from "@reintersect/ui/image-gallery";
  import { createMutation } from "@tanstack/svelte-query";
  import { getContext } from "svelte";
  import { toast } from "svelte-sonner";
  import { UPLOAD_PROVIDER_CONTEXT_KEY } from "#svelte/nodes/file/uploadProviderContext.ts";
  import {
    downloadSavedImage,
    SAVE_IMAGE_LABEL,
  } from "#svelte/nodes/image/saveImageAction.svelte.ts";

  interface Props {
    image: GalleryItem | undefined;
    source: ImageGallerySource;
  }

  const { image, source }: Props = $props();

  const provider = getContext<UploadProviderContext | undefined>(UPLOAD_PROVIDER_CONTEXT_KEY);
  const analytics = getImageGalleryAnalytics();
  const previewAnalytics = getFilePreviewAnalytics();
  const save = createMutation(() => ({
    ...provider?.downloadImageMutationOptions,
    onSuccess: downloadSavedImage,
    onError: () => {
      toast.error(m.editor_image_save_failed());
      reportImageGalleryOutcome(analytics, {
        event: "image_gallery_failed",
        properties: { source, reason: "download" },
      });
    },
  }));
  const download = createMutation(() => ({
    ...provider?.downloadMutationOptions,
    onSuccess: downloadSavedImage,
  }));

  const documentMeta = $derived(image?.document);
  const fileId = $derived(image?.fileId ?? documentMeta?.fileId);
  const pending = $derived(documentMeta ? download.isPending : save.isPending);
  const idleLabel = $derived(documentMeta ? m.editor_file_download() : SAVE_IMAGE_LABEL);
  const busyLabel = $derived(
    documentMeta ? m.editor_file_downloading_label() : m.editor_image_saving_label(),
  );
  const busyTitle = $derived(documentMeta ? m.editor_file_downloading() : m.editor_image_saving());

  const downloadDocument = (meta: GalleryDocumentMeta) =>
    download.mutate(meta.fileId, {
      onError: () => {
        toast.error(m.editor_file_could_not_download());
        reportFilePreviewOutcome(previewAnalytics, {
          event: "file_preview_failed",
          properties: { kind: meta.kind, source, reason: "download" },
        });
      },
    });

  const onDownload = () => {
    if (documentMeta) return downloadDocument(documentMeta);
    if (fileId) save.mutate(fileId);
  };
</script>

{#if documentMeta?.openUrl}
  <GalleryOpenOriginal href={documentMeta.openUrl} />
{/if}
{#if fileId && provider}
  <Button
    variant="ghost"
    size="icon"
    class="size-11 text-muted-foreground hover:text-foreground [&_svg]:size-5"
    aria-label={pending ? busyLabel : idleLabel}
    title={pending ? busyTitle : idleLabel}
    disabled={pending}
    onclick={onDownload}
  >
    <Download aria-hidden="true" />
  </Button>
{:else if image && !documentMeta && !image.fileId}
  <Button
    variant="ghost"
    size="icon"
    class="size-11 text-muted-foreground hover:text-foreground [&_svg]:size-5"
    href={image.src}
    target="_blank"
    rel="noopener noreferrer"
    aria-label={m.common_actions_open_original()}
    title={m.common_actions_open_original()}
  >
    <ExternalLink aria-hidden="true" />
  </Button>
{/if}
