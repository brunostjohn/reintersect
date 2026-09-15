<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { ImageAttributes } from "#svelte/nodes/image/gallery/types.ts";
  import Info from "@lucide/svelte/icons/info";
  import { BlurhashCanvas, cn } from "@reintersect/ui";
  import { untrack } from "svelte";
  import {
    getPreferredImageDimensions,
    MAX_IMAGE_HEIGHT,
    MIN_IMAGE_HEIGHT,
    MIN_IMAGE_WIDTH,
  } from "#svelte/nodes/image/extension.ts";
  import { isImageSrcLoaded, markImageSrcLoaded } from "#svelte/nodes/image/loadedImageSrcs.ts";
  import { isUrl } from "#svelte/nodes/image/utils.ts";
  import { getAssetUrl } from "#svelte/nodes/utils.ts";

  interface Props extends ImageAttributes {
    naturalWidth?: number;
    naturalHeight?: number;
    onNaturalSize?: (width: number, height: number) => void;
    attachment?: Attachment<HTMLElement>;
  }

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
    attachment,
  }: Props = $props();

  const imageWidth = $derived(Math.round(width ?? 0) || naturalWidth || MIN_IMAGE_WIDTH);
  const imageHeight = $derived(Math.round(height ?? 0) || naturalHeight || MIN_IMAGE_HEIGHT);
  const imageLayout = $derived(
    getPreferredImageDimensions({ width: imageWidth, height: imageHeight }),
  );

  type ImageStatus = "loading" | "loaded" | "error";

  const imageSrc = $derived.by(() => {
    if (!src) return undefined;
    if (src.startsWith("blob:")) return src;
    if (isUrl(src)) return src;
    return getAssetUrl("image", `${src}/${title}`);
  });

  let imageStatus = $state<ImageStatus>(
    isImageSrcLoaded(untrack(() => imageSrc)) ? "loaded" : "loading",
  );

  const onImageLoad = (ev: Event) => {
    const img = ev.target as HTMLImageElement;
    onNaturalSize?.(img.naturalWidth || img.width, img.naturalHeight || img.height);
    markImageSrcLoaded(imageSrc);
    imageStatus = "loaded";
  };

  const onImageError = () => {
    imageStatus = "error";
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
        hash={blurhash ?? undefined}
        width={imageLayout.preferredWidth}
        height={imageLayout.preferredHeight}
        class="absolute inset-0 size-full rounded object-contain"
      />
    {/if}
    <button
      type="button"
      class="image-gallery-trigger block size-full rounded"
      aria-label={alt ? `View image: ${alt}` : "View image"}
      disabled={imageStatus === "loading"}
      {@attach attachment}
    >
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
    </button>
  </div>
</div>
