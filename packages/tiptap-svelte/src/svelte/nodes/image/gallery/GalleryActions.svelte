<script lang="ts">
  import type { ImageGallerySource } from "@reintersect/ui/image-gallery";
  import type { UploadProviderContext } from "#svelte/nodes/file/uploadProviderContext.ts";
  import type { GalleryItem } from "./types.ts";
  import Download from "@lucide/svelte/icons/download";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import { Button } from "@reintersect/ui";
  import {
    getImageGalleryAnalytics,
    reportImageGalleryOutcome,
  } from "@reintersect/ui/image-gallery";
  import { createMutation } from "@tanstack/svelte-query";
  import { getContext } from "svelte";
  import { toast } from "svelte-sonner";
  import { UPLOAD_PROVIDER_CONTEXT_KEY } from "#svelte/nodes/file/uploadProviderContext.ts";

  interface Props {
    image: GalleryItem | undefined;
    source: ImageGallerySource;
  }

  const { image, source }: Props = $props();

  const provider = getContext<UploadProviderContext | undefined>(UPLOAD_PROVIDER_CONTEXT_KEY);
  const analytics = getImageGalleryAnalytics();
  const download = createMutation(() => ({
    ...provider?.downloadMutationOptions,
    onSuccess: (data: { url: string; fileName: string }) => {
      const anchor = document.createElement("a");
      anchor.href = data.url;
      anchor.download = data.fileName;
      anchor.click();
    },
    onError: () => {
      toast.error("Could not download image. Try again.");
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
    aria-label={download.isPending ? "Downloading image" : "Download"}
    title={download.isPending ? "Downloading…" : "Download"}
    disabled={download.isPending}
    onclick={() => image?.fileId && download.mutate(image.fileId)}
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
    aria-label="Open original"
    title="Open original"
  >
    <ExternalLink aria-hidden="true" />
  </Button>
{/if}
