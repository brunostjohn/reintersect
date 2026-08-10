<script lang="ts">
  import Info from "@lucide/svelte/icons/info";
  import { createMutation } from "@tanstack/svelte-query";
  import { getContext, untrack } from "svelte";
  import Zoom from "svelte-medium-image-zoom";
  import {
    UPLOAD_PROVIDER_CONTEXT_KEY,
    type UploadProviderContext,
  } from "#svelte/nodes/file/uploadProviderContext.ts";
  import "svelte-medium-image-zoom/dist/styles.css";
  import { BlurhashCanvas, cn } from "@reintersect/ui";
  import {
    getPreferredImageDimensions,
    MAX_IMAGE_HEIGHT,
    MIN_IMAGE_HEIGHT,
    MIN_IMAGE_WIDTH,
  } from "#svelte/nodes/image/extension.ts";
  import { isImageSrcLoaded, markImageSrcLoaded } from "#svelte/nodes/image/loadedImageSrcs.ts";
  import { isUrl } from "#svelte/nodes/image/utils.ts";
  import { getAssetUrl } from "#svelte/nodes/utils.ts";
  import { invariant } from "#svelte/utils.ts";
  import ImageActions from "./ImageActions.svelte";

  const {
    src,
    alt,
    title,
    id,
    width,
    height,
    blurhash,
    naturalWidth,
    naturalHeight,
    onNaturalSize,
  } = $props();

  const imageWidth = $derived(Math.round(width) || naturalWidth || MIN_IMAGE_WIDTH);
  const imageHeight = $derived(Math.round(height) || naturalHeight || MIN_IMAGE_HEIGHT);
  const imageLayout = $derived(
    getPreferredImageDimensions({ width: imageWidth, height: imageHeight }),
  );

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

  let imageStatus = $state<ImageStatus>(
    isImageSrcLoaded(untrack(() => imageSrc)) ? "loaded" : "loading",
  );

  const uploadProvider = getContext<UploadProviderContext | undefined>(UPLOAD_PROVIDER_CONTEXT_KEY);
  invariant(uploadProvider, "Upload provider context not found");
  const downloadMutation = createMutation(() => uploadProvider.downloadMutationOptions);

  const onImageLoad = (ev: Event) => {
    const img = ev.target as HTMLImageElement;
    onNaturalSize?.(img.naturalWidth || img.width, img.naturalHeight || img.height);
    markImageSrcLoaded(imageSrc);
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

<div class="flex justify-center">
  <div
    class="tiptap-image group/node-image group relative object-contain"
    contenteditable="false"
    role="presentation"
    style={`width: min(${imageLayout.preferredWidth}px, 100%); min-width: min(${MIN_IMAGE_WIDTH}px, 100%); max-height: ${MAX_IMAGE_HEIGHT}px; aspect-ratio: ${imageLayout.aspectRatio};`}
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
        width={imageLayout.preferredWidth}
        height={imageLayout.preferredHeight}
        class="absolute inset-0 size-full rounded object-contain"
      />
    {/if}
    <div class="size-full [&>[data-smiz]]:size-full [&_[data-smiz-content]]:size-full">
      <Zoom is_zoomed={isZoomed} on_zoom_change={onZoomChange}>
        <img
          src={imageSrc}
          alt={alt || ""}
          {title}
          {id}
          width={imageWidth}
          height={imageHeight}
          class={cn("size-full cursor-pointer object-contain", {
            "opacity-0": imageStatus !== "loaded",
          })}
          onload={onImageLoad}
          onerror={onImageError}
        >
      </Zoom>
    </div>
    {#if imageStatus === "loaded"}
      <ImageActions
        shouldMerge={imageLayout.shouldMergeActions}
        onView={() => onZoomChange(true)}
        {onDownload}
      />
    {/if}
  </div>
</div>
