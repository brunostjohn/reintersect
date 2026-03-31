<script lang="ts" module>
  const MAX_HEIGHT = 600;
  const MIN_HEIGHT = 120;
  const MIN_WIDTH = 120;
</script>

<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import Info from "@lucide/svelte/icons/info";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Trash from "@lucide/svelte/icons/trash";
  import Zoom from "svelte-medium-image-zoom";
  import { cn } from "$lib/utils";
  import "svelte-medium-image-zoom/dist/styles.css";
  import { DEV } from "esm-env";
  import {
    ActionButton,
    ActionWrapper,
    ImageActions,
    ImageOverlay,
    ResizeHandle,
  } from "$lib/components/tiptap/image/components";
  import { useDragResize } from "$lib/components/tiptap/image/dragResize.svelte";
  import {
    blobUrlToBase64,
    type ElementDimensions,
    type ImageState,
    isUrl,
  } from "$lib/components/tiptap/image/utils";
  import NodeViewWrapper from "$lib/components/tiptap/NodeViewWrapper.svelte";
  import { normalizeUploadResponse } from "$lib/components/tiptap/utils";

  const { editor, node, selected, updateAttributes }: NodeViewProps = $props();

  const {
    src: initialSrc,
    width: initialWidth,
    height: initialHeight,
    fileName,
  } = $derived(node.attrs);

  let newSrc = $state<string | undefined>();
  const imageSrc = $derived(newSrc ?? initialSrc);

  let modifiedHeight = $state<number | undefined>(undefined);
  const imageHeight = $derived(modifiedHeight ?? initialHeight);

  let modifiedWidth = $state<number | undefined>(undefined);
  const imageWidth = $derived(modifiedWidth ?? initialWidth);

  let uploadAttempted = false;

  const initSrc = $derived.by(() => {
    if (typeof initialSrc === "string") {
      return initialSrc;
    }
    return initialSrc.src;
  });

  let imageState = $state<Omit<ImageState, "src" | "naturalSize">>({
    isServerUploading: false,
    imageLoaded: false,
    isZoomed: false,
    error: false,
  });

  let containerRef = $state<HTMLElement | undefined>();

  let activeResizeHandle = $state<"left" | "right" | null>(null);

  const onDimensionsChange = ({ width, height }: ElementDimensions) => {
    updateAttributes({ width, height });
  };

  const aspectRatio = $derived(imageWidth / imageHeight);
  const maxWidth = $derived(MAX_HEIGHT * aspectRatio);
  const containerMaxWidth = $derived(
    containerRef
      ? parseFloat(getComputedStyle(containerRef).getPropertyValue("--editor-width"))
      : Infinity,
  );

  const isLink = $derived(isUrl(initialSrc));

  const onDownload = () =>
    editor.commands.downloadImage({ src: node.attrs.src, alt: node.attrs.alt });
  const onCopy = () => editor.commands.copyImage({ src: node.attrs.src });
  const onCopyLink = () => editor.commands.copyLink({ src: node.attrs.src });
  const onRemoveImg = () =>
    editor.commands.command(({ tr, dispatch }) => {
      const { selection } = tr;
      const nodeAtSelection = tr.doc.nodeAt(selection.from);

      if (nodeAtSelection && nodeAtSelection.type.name === "image") {
        if (dispatch) {
          tr.deleteSelection();
          return true;
        }
      }
      return false;
    });
  const onViewClick = (isZoomed: boolean) => (imageState.isZoomed = isZoomed);

  const dragResize = useDragResize(() => ({
    initialWidth: imageWidth,
    initialHeight: imageHeight,
    contentWidth: imageWidth,
    contentHeight: imageHeight,
    gridInterval: 0.1,
    onDimensionsChange,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    maxWidth: containerMaxWidth > 0 ? containerMaxWidth : maxWidth,
  }));

  const shouldMerge = $derived(dragResize.currentWidth <= 180);

  const handleImageLoad = (ev: Event) => {
    const img = ev.target as HTMLImageElement;
    const naturalWidth = img.naturalWidth || img.width;
    const naturalHeight = img.naturalHeight || img.height;

    // Use half the natural size if initial dimensions weren't set
    const initialDisplayWidth = initialWidth ?? Math.round(naturalWidth / 2);
    const initialDisplayHeight = initialHeight ?? Math.round(naturalHeight / 2);

    modifiedHeight = initialDisplayHeight;
    modifiedWidth = initialDisplayWidth;
    imageState.imageLoaded = true;

    // Update dragResize with actual image dimensions if they weren't set initially
    if (!(initialWidth && initialHeight)) {
      dragResize.updateDimensions(() => ({
        width: initialDisplayWidth,
        height: initialDisplayHeight,
      }));
    }

    updateAttributes({
      width: initialDisplayWidth,
      height: initialDisplayHeight,
      alt: img.alt,
      title: img.title,
    });
  };

  const handleImageError = () => {
    imageState.error = true;
    imageState.imageLoaded = true;
  };

  const handleResizeStart = (direction: "left" | "right") => (event: PointerEvent) => {
    activeResizeHandle = direction;
    dragResize.initiateResize(direction)(event);
  };

  const handleResizeEnd = () => {
    activeResizeHandle = null;
  };

  $effect(() => {
    if (!dragResize.isResizing) {
      handleResizeEnd();
    }
  });

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const handleImage = async () => {
    if (!initSrc.startsWith("blob:") || uploadAttempted) {
      return;
    }

    uploadAttempted = true;
    const imageExtension = editor.options.extensions.find((ext) => ext.name === "image");
    const { uploadFn } = imageExtension?.options ?? {};

    if (!uploadFn) {
      try {
        const base64 = await blobUrlToBase64(initSrc);
        newSrc = base64;
        updateAttributes({ src: base64 });
      } catch {
        imageState = {
          ...imageState,
          error: true,
        };
      }
      return;
    }

    try {
      imageState = {
        ...imageState,
        isServerUploading: true,
      };
      const response = await fetch(initSrc);
      const blob = await response.blob();
      const file = new File([blob], fileName, { type: blob.type });

      const url = await uploadFn(file, editor);
      const normalizedData = normalizeUploadResponse(url);

      imageState = {
        ...imageState,
        ...normalizedData,
        isServerUploading: false,
      };

      updateAttributes(normalizedData);
    } catch (error) {
      if (DEV) console.error(error);

      imageState = {
        ...imageState,
        error: true,
        isServerUploading: false,
      };
    }
  };
</script>

<NodeViewWrapper
  bind:element={containerRef}
  data-drag-handle
  class="relative text-center leading-none"
>
  <div
    class="group/node-image relative rounded-md object-contain"
    style={`max-width: min(${maxWidth}px, 100%); width: ${dragResize.currentWidth}px; max-height: ${MAX_HEIGHT}px; aspect-ratio: ${imageWidth} / ${imageHeight};`}
  >
    <div
      class={cn("relative flex h-full cursor-default flex-col items-center gap-2 rounded", {
        "outline outline-2 outline-offset-1 outline-primary": selected || dragResize.isResizing,
      })}
    >
      <div class="h-full">
        <div class="relative h-full">
          {#if imageState.isServerUploading && !imageState.error}
            <div class="absolute inset-0 flex items-center justify-center">
              <LoaderCircle class="size-7 animate-spin" />
            </div>
          {/if}

          {#if imageState.error}
            <div class="absolute inset-0 flex flex-col items-center justify-center">
              <Info class="size-8 text-destructive" />
              <p class="mt-2 text-sm text-muted-foreground">Failed to load image</p>
            </div>
          {/if}

          <Zoom is_zoomed={imageState.isZoomed} on_zoom_change={onViewClick}>
            <img
              class={cn("h-auto rounded object-contain transition-shadow", {
                "opacity-0": !imageState.imageLoaded || imageState.error,
              })}
              style={`max-width: min(100%, ${maxWidth}px); min-width: ${MIN_WIDTH}px; max-height: ${MAX_HEIGHT}px;`}
              width={dragResize.currentWidth}
              height={dragResize.currentHeight}
              src={imageSrc}
              onerror={handleImageError}
              onload={handleImageLoad}
              alt={node.attrs.alt || ""}
              title={node.attrs.title || ""}
              id={node.attrs.id}
            >
          </Zoom>

          {#if imageState.isServerUploading}
            <ImageOverlay />
          {/if}

          {#if editor.isEditable && imageState.imageLoaded && !imageState.error && !imageState.isServerUploading}
            <ResizeHandle
              onpointerdown={handleResizeStart("left")}
              class={cn("left-1", {
                hidden: dragResize.isResizing && activeResizeHandle === "right",
              })}
              isResizing={dragResize.isResizing && activeResizeHandle === "left"}
            />
            <ResizeHandle
              onpointerdown={handleResizeStart("right")}
              class={cn("right-1", {
                hidden: dragResize.isResizing && activeResizeHandle === "left",
              })}
              isResizing={dragResize.isResizing && activeResizeHandle === "right"}
            />
          {/if}

          {#if imageState.error}
            <ActionWrapper>
              <ActionButton tooltip="Remove image" onclick={onRemoveImg}
                ><Trash className="size-4" /></ActionButton
              >
            </ActionWrapper>
          {/if}

          {#if !(dragResize.isResizing || imageState.error || imageState.isServerUploading)}
            <ImageActions
              {shouldMerge}
              {isLink}
              onView={() => onViewClick(true)}
              {onDownload}
              {onCopy}
              {onCopyLink}
            />
          {/if}
        </div>
      </div>
    </div>
  </div>
</NodeViewWrapper>
