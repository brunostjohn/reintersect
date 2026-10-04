<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import Info from "@lucide/svelte/icons/info";
  import Scaling from "@lucide/svelte/icons/scaling";
  import Trash from "@lucide/svelte/icons/trash";
  import { m } from "@reintersect/copy/messages";
  import BlurhashCanvas from "@reintersect/ui/components/BlurhashCanvas";
  import { cn } from "@reintersect/ui/utils";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import { useImageGallery } from "#svelte/nodes/image/gallery/context.svelte.ts";
  import { resolveGalleryImage } from "#svelte/nodes/image/gallery/image.ts";
  import { useMediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
  import { ActionButton, ActionWrapper } from "./components";
  import {
    getPreferredImageDimensions,
    MAX_IMAGE_HEIGHT,
    MAX_IMAGE_WIDTH,
    MIN_IMAGE_HEIGHT,
    MIN_IMAGE_WIDTH,
  } from "./extension";
  import { useImageColumn } from "./imageColumn.ts";
  import { attachImageGesture } from "./imageGesture.ts";
  import {
    attachmentImageSizes,
    buildAttachmentPictureSources,
    isFileUploadSrc,
  } from "./pictureSources.ts";
  import { scrollAfterImageLoad, updateImageMetadata } from "./utils";

  const { node, selected, getPos, deleteNode, editor }: NodeViewProps = $props();

  const gallery = useImageGallery();
  const media = useMediaAdapter();

  const {
    src: initialSrc,
    width: initialWidth,
    height: initialHeight,
    title,
    blurhash,
  } = $derived(node.attrs);

  const fileUploadId = $derived(isFileUploadSrc(initialSrc) ? initialSrc : undefined);
  const originalSrc = $derived(
    fileUploadId === undefined ? initialSrc || undefined : media?.imageUrl({ fileUploadId, title }),
  );
  const hasStoredDimensions = $derived(Boolean(initialWidth && initialHeight));
  const imageColumn = useImageColumn();

  let failedVariantsFor = $state<string>();
  const variantsFailed = $derived(fileUploadId !== undefined && failedVariantsFor === fileUploadId);
  let paintedOriginalFor = $state<string>();
  const originalPainted = $derived(
    fileUploadId !== undefined && paintedOriginalFor === fileUploadId,
  );
  const picture = $derived(
    fileUploadId !== undefined &&
      media &&
      hasStoredDimensions &&
      !variantsFailed &&
      !originalPainted
      ? buildAttachmentPictureSources({
          variantUrl: media.variantUrl,
          fileUploadId,
          title,
          width: Math.round(initialWidth ?? 0) || undefined,
          sizes: attachmentImageSizes({
            column: imageColumn.current,
            slotWidth: getPreferredImageDimensions({ width: initialWidth, height: initialHeight })
              .preferredWidth,
          }),
        })
      : undefined,
  );
  const imageSrc = $derived(picture?.src ?? originalSrc);

  let imageStatus = $state<"loading" | "loaded" | "error">("loading");

  const onImageError = () => {
    if (picture) {
      failedVariantsFor = fileUploadId;
      return;
    }
    imageStatus = "error";
  };

  let naturalHeight = $state<number | undefined>(undefined);
  const imageHeight = $derived(naturalHeight ?? (initialHeight || MIN_IMAGE_HEIGHT));

  let naturalWidth = $state<number | undefined>(undefined);
  const imageWidth = $derived(naturalWidth ?? (initialWidth || MIN_IMAGE_WIDTH));

  let containerRef = $state<HTMLElement | undefined>();

  const showBlurhash = $derived(Boolean(blurhash) && imageStatus === "loading");

  const containerMaxWidth = $derived(
    containerRef
      ? parseFloat(getComputedStyle(containerRef).getPropertyValue("--editor-width"))
      : Infinity,
  );
  const boundedContainerWidth = $derived(
    Number.isFinite(containerMaxWidth) && containerMaxWidth > 0
      ? containerMaxWidth
      : MAX_IMAGE_WIDTH,
  );

  const imageLayout = $derived(
    getPreferredImageDimensions({ width: imageWidth, height: imageHeight }),
  );

  const handleImageLoad = (ev: Event) => {
    const img = ev.target as HTMLImageElement;
    const loadedNaturalWidth = img.naturalWidth || img.width;
    const loadedNaturalHeight = img.naturalHeight || img.height;

    imageStatus = "loaded";

    if (picture) {
      scrollAfterImageLoad({ editor, getPos });
      return;
    }

    paintedOriginalFor = fileUploadId;
    naturalHeight = loadedNaturalHeight;
    naturalWidth = loadedNaturalWidth;

    if (!hasStoredDimensions) {
      updateImageMetadata({
        editor,
        getPos,
        attributes: {
          width: loadedNaturalWidth,
          height: loadedNaturalHeight,
          alt: img.alt,
          title: img.title,
        },
      });
    } else scrollAfterImageLoad({ editor, getPos });
  };

  const galleryAttachment = gallery?.attach(() => resolveGalleryImage(node.attrs, media), {
    openOnClick: false,
  });

  const attachGalleryGesture = (element: HTMLImageElement) =>
    attachImageGesture(element, {
      canOpen: () => selected && imageStatus === "loaded",
      open: (event) => gallery?.open(event),
      focus: () => editor.view.focus(),
    });
</script>

<NodeViewWrapper
  bind:element={containerRef}
  data-drag-handle
  class="relative flex justify-center text-center leading-none"
>
  <div
    {@attach galleryAttachment}
    class="group/node-image relative rounded-md object-contain"
    style={`width: min(${imageLayout.preferredWidth}px, ${boundedContainerWidth}px, 100%); min-width: min(${MIN_IMAGE_WIDTH}px, 100%); max-height: ${MAX_IMAGE_HEIGHT}px; aspect-ratio: ${imageWidth} / ${imageHeight};`}
  >
    <div
      class={cn("relative flex size-full cursor-default flex-col items-center gap-2 rounded", {
        "outline outline-2 outline-offset-1 outline-primary": selected,
      })}
    >
      <div class="size-full">
        <div class="relative size-full">
          {#if imageStatus === "error"}
            <div class="absolute inset-0 flex flex-col items-center justify-center">
              <Info class="size-8 text-destructive" />
              <p class="mt-2 text-sm text-muted-foreground">
                {m.common_feedback_failed_to_load_image()}
              </p>
            </div>
          {/if}

          {#if showBlurhash}
            <div class="absolute inset-0 overflow-hidden">
              <BlurhashCanvas
                hash={blurhash}
                show={showBlurhash}
                width={imageLayout.preferredWidth}
                height={imageLayout.preferredHeight}
                class="size-full rounded object-contain"
              />
            </div>
          {/if}

          <picture class="contents">
            {#each picture?.sources ?? [] as source (source.type)}
              <source type={source.type} srcset={source.srcset} sizes={picture?.sizes}>
            {/each}
            <img
              {@attach attachGalleryGesture}
              tabindex="-1"
              class={cn("size-full rounded object-contain transition-shadow", {
                "opacity-0": imageStatus !== "loaded",
                "cursor-zoom-in": selected && imageStatus === "loaded",
              })}
              style={`min-width: min(${MIN_IMAGE_WIDTH}px, 100%); max-height: ${MAX_IMAGE_HEIGHT}px;`}
              width={imageWidth}
              height={imageHeight}
              src={imageSrc}
              srcset={picture?.srcset}
              sizes={picture?.sizes}
              onerror={onImageError}
              onload={handleImageLoad}
              alt={node.attrs.alt || ""}
              title={node.attrs.title || ""}
              id={node.attrs.id}
            >
          </picture>

          {#if imageStatus === "error"}
            <ActionWrapper>
              <ActionButton tooltip={m.common_actions_remove_image()} onclick={deleteNode}>
                <Trash className="size-4" />
              </ActionButton>
            </ActionWrapper>
          {/if}

          {#if imageStatus === "loaded"}
            <ActionWrapper>
              <ActionButton
                tooltip={m.common_a11y_view_image()}
                onclick={(event) => gallery?.open(event)}
              >
                <Scaling class="size-4" />
              </ActionButton>
            </ActionWrapper>
          {/if}
        </div>
      </div>
    </div>
  </div>
</NodeViewWrapper>
