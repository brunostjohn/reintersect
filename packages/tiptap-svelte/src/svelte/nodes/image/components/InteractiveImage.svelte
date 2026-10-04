<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { ImageAttributes } from "#svelte/nodes/image/gallery/types.ts";
  import Info from "@lucide/svelte/icons/info";
  import { m } from "@reintersect/copy/messages";
  import BlurhashCanvas from "@reintersect/ui/components/BlurhashCanvas";
  import { cn } from "@reintersect/ui/utils";
  import { untrack } from "svelte";
  import {
    getPreferredImageDimensions,
    MAX_IMAGE_HEIGHT,
    MAX_IMAGE_WIDTH,
    MIN_IMAGE_HEIGHT,
    MIN_IMAGE_WIDTH,
  } from "#svelte/nodes/image/extension.ts";
  import { useImageColumn } from "#svelte/nodes/image/imageColumn.ts";
  import { isImageSrcLoaded, markImageSrcLoaded } from "#svelte/nodes/image/loadedImageSrcs.ts";
  import { useMediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
  import {
    attachmentImageSizes,
    buildAttachmentPictureSources,
    isFileUploadSrc,
  } from "#svelte/nodes/image/pictureSources.ts";
  import { useSaveImageAction } from "#svelte/nodes/image/saveImageAction.svelte.ts";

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

  const media = useMediaAdapter();
  const fileUploadId = $derived(isFileUploadSrc(src) ? src : undefined);
  const originalSrc = $derived(
    fileUploadId === undefined ? src || undefined : media?.imageUrl({ fileUploadId, title }),
  );

  const imageColumn = useImageColumn();
  const slotWidth = $derived(width && height ? imageLayout.preferredWidth : MAX_IMAGE_WIDTH);

  let failedVariantsFor = $state<string>();
  const variantsFailed = $derived(fileUploadId !== undefined && failedVariantsFor === fileUploadId);
  const picture = $derived(
    fileUploadId !== undefined && media && !variantsFailed
      ? buildAttachmentPictureSources({
          variantUrl: media.variantUrl,
          fileUploadId,
          title,
          width: Math.round(width ?? 0) || undefined,
          sizes: attachmentImageSizes({
            column: imageColumn.current,
            slotWidth,
          }),
        })
      : undefined,
  );
  const imageSrc = $derived(picture?.src ?? originalSrc);
  const saveImageAction = useSaveImageAction(() => fileUploadId);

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
    if (picture) {
      failedVariantsFor = fileUploadId;
      return;
    }
    imageStatus = "error";
  };
</script>

<div class="flex justify-center" {@attach saveImageAction}>
  <div
    class="tiptap-image group/node-image group relative object-contain"
    contenteditable="false"
    role="presentation"
    style={`width: min(${imageLayout.preferredWidth}px, 100%); min-width: min(${MIN_IMAGE_WIDTH}px, 100%); max-height: ${MAX_IMAGE_HEIGHT}px; aspect-ratio: ${imageLayout.aspectRatio};`}
  >
    {#if imageStatus === "error"}
      <div class="absolute inset-0 flex flex-col items-center justify-center">
        <Info class="size-8 text-destructive" />
        <p class="mt-2 text-sm text-muted-foreground">{m.common_feedback_failed_to_load_image()}</p>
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
      aria-label={alt ? m.common_a11y_view_image_with_alt({ alt }) : m.common_a11y_view_image()}
      disabled={imageStatus === "loading"}
      {@attach attachment}
    >
      <picture class="contents">
        {#each picture?.sources ?? [] as source (source.type)}
          <source type={source.type} srcset={source.srcset} sizes={picture?.sizes}>
        {/each}
        <img
          src={imageSrc}
          srcset={picture?.srcset}
          sizes={picture?.sizes}
          alt={alt || ""}
          {title}
          {id}
          width={imageWidth}
          height={imageHeight}
          loading="lazy"
          decoding="async"
          class={cn("size-full cursor-pointer object-contain", {
            "opacity-0": imageStatus !== "loaded",
          })}
          onload={onImageLoad}
          onerror={onImageError}
        >
      </picture>
    </button>
  </div>
</div>
