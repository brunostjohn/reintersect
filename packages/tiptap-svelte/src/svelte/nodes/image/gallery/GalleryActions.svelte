<script lang="ts">
  import type { ImageGallerySource } from "@reintersect/ui/image-gallery";
  import type { UploadProviderContext } from "#svelte/nodes/file/uploadProviderContext.ts";
  import type { GalleryItem } from "./types.ts";
  import Download from "@lucide/svelte/icons/download";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import {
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
</script>

{#if image?.fileId && provider}
  <Button
    variant="ghost"
    size="icon"
    class="size-11 text-muted-foreground hover:text-foreground [&_svg]:size-5"
    aria-label={save.isPending ? m.editor_image_saving_label() : SAVE_IMAGE_LABEL}
    title={save.isPending ? m.editor_image_saving() : SAVE_IMAGE_LABEL}
    disabled={save.isPending}
    onclick={() => image?.fileId && save.mutate(image.fileId)}
  >
    <Download aria-hidden="true" />
  </Button>
{:else if image && !image.fileId}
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
