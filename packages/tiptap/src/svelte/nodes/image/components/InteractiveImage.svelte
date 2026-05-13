<script lang="ts">
  import type { DownloadMutationOptions } from "@/svelte/nodes/file/fileHandler";
  import Info from "@lucide/svelte/icons/info";
  import { createMutation } from "@tanstack/svelte-query";
  import { getAllContexts } from "svelte";
  import Zoom from "svelte-medium-image-zoom";
  import "svelte-medium-image-zoom/dist/styles.css";
  import { BlurhashCanvas, cn } from "@reintersect/ui";
  import { MIN_IMAGE_HEIGHT, MIN_IMAGE_WIDTH } from "@/svelte/nodes/image/extension";
  import { isUrl } from "@/svelte/nodes/image/utils";
  import { getAssetUrl } from "@/svelte/nodes/utils";
  import { invariant } from "@/svelte/utils";
  import ImageActions from "./ImageActions.svelte";

  const { src, alt, title, id, width, height, blurhash } = $props();
  const realWidth = $derived(Math.round(width) || MIN_IMAGE_WIDTH);
  const realHeight = $derived(Math.round(height) || MIN_IMAGE_HEIGHT);

  type ImageStatus = "loading" | "loaded" | "error";

  let isZoomed = $state(false);

  const onZoomChange = (zoomed: boolean) => {
    isZoomed = zoomed;
  };

  const imageSrc = $derived.by(() => {
    if (!src) return undefined;
    if (src.startsWith("blob:")) return src;
    if (isUrl(src)) return src;
    return getAssetUrl("image", `${src}/${title}`);
  });

  const shouldMerge = $derived(width <= 180);

  let imageStatus = $state<ImageStatus>("loading");

  const uploadProvider = getAllContexts().get("uploadProvider");
  const downloadMutationOptions = uploadProvider?.downloadMutationOptions as
    | DownloadMutationOptions
    | undefined;
  invariant(downloadMutationOptions, "Download mutation options not found");
  const downloadMutation = createMutation(() => downloadMutationOptions);

  const onImageLoad = () => {
    imageStatus = "loaded";
  };

  const onImageError = () => {
    imageStatus = "error";
  };

  const onDownload = async () => {
    const data = await downloadMutation.mutateAsync(id);
    const a = document.createElement("a");
    a.href = data.url;
    a.download = data.fileName;
    a.click();
  };
</script>

<div
  class="tiptap-image group/node-image group relative object-contain"
  contenteditable="false"
  role="presentation"
  style={`width: ${realWidth}px; height: ${realHeight}px;`}
>
  {#if imageStatus === "error"}
    <div class="absolute inset-0 flex flex-col items-center justify-center">
      <Info class="size-8 text-destructive" />
      <p class="mt-2 text-sm text-muted-foreground">Failed to load image</p>
    </div>
  {/if}

  {#if imageStatus === "loading"}
    <BlurhashCanvas
      show={true}
      hash={blurhash}
      width={realWidth}
      height={realHeight}
      class="absolute left-1/2 top-0 -translate-x-1/2 rounded object-contain"
    />
  {/if}
  <Zoom is_zoomed={isZoomed} on_zoom_change={onZoomChange}>
    <img
      src={imageSrc}
      alt={alt || ""}
      {title}
      {id}
      width={realWidth}
      height={realHeight}
      class={cn("cursor-pointer", {
        "opacity-0": imageStatus !== "loaded",
      })}
      onload={onImageLoad}
      onerror={onImageError}
    >
  </Zoom>
  {#if imageStatus === "loaded"}
    <ImageActions {shouldMerge} isLink={false} onView={() => onZoomChange(true)} {onDownload} />
  {/if}
</div>
