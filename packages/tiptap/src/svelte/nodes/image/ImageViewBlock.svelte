<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import Info from "@lucide/svelte/icons/info";
  import Trash from "@lucide/svelte/icons/trash";
  import { createMutation } from "@tanstack/svelte-query";
  import { getAllContexts } from "svelte";
  import Zoom from "svelte-medium-image-zoom";
  import "svelte-medium-image-zoom/dist/styles.css";
  import type { DownloadMutationOptions } from "@/svelte/nodes/file/fileHandler";
  import { BlurhashCanvas, cn } from "@reintersect/ui";
  import NodeViewWrapper from "@/lib/svelte/NodeViewWrapper.svelte";
  import { getAssetUrl } from "@/svelte/nodes/utils";
  import { invariant } from "@/svelte/utils";
  import { ActionButton, ActionWrapper, ImageActions, ResizeHandle } from "./components";
  import { useDragResize } from "./dragResize.svelte";
  import { MAX_IMAGE_HEIGHT, MIN_IMAGE_HEIGHT, MIN_IMAGE_WIDTH } from "./extension";
  import { type ElementDimensions, type ImageState, isUrl } from "./utils";

  const { editor, node, selected, updateAttributes }: NodeViewProps = $props();

  const {
    src: initialSrc,
    width: initialWidth,
    height: initialHeight,
    title,
    blurhash,
  } = $derived(node.attrs);

  const imageSrc = $derived.by(() => {
    if (!initialSrc) return undefined;
    if (initialSrc.startsWith("blob:")) return initialSrc;
    if (isUrl(initialSrc)) return initialSrc;
    return getAssetUrl("image", `${initialSrc}/${title}`);
  });

  let imageStatus = $state<"loading" | "loaded" | "error">("loading");

  const onImageError = () => {
    imageStatus = "error";
  };

  let modifiedHeight = $state<number | undefined>(undefined);
  const imageHeight = $derived(modifiedHeight ?? (initialHeight || MIN_IMAGE_HEIGHT));

  let modifiedWidth = $state<number | undefined>(undefined);
  const imageWidth = $derived(modifiedWidth ?? (initialWidth || MIN_IMAGE_WIDTH));

  let imageState = $state<Omit<ImageState, "src" | "naturalSize">>({
    imageLoaded: false,
    isZoomed: false,
    error: false,
  });

  let containerRef = $state<HTMLElement | undefined>();

  let activeResizeHandle = $state<"left" | "right" | null>(null);

  const showBlurhash = $derived(Boolean(blurhash) && imageStatus === "loading");

  const onDimensionsChange = ({ width, height }: ElementDimensions) => {
    updateAttributes({ width: Math.round(width), height: Math.round(height) });
  };

  const aspectRatio = $derived(imageWidth / imageHeight);
  const maxWidth = $derived(MAX_IMAGE_HEIGHT * aspectRatio);
  const containerMaxWidth = $derived(
    containerRef
      ? parseFloat(getComputedStyle(containerRef).getPropertyValue("--editor-width"))
      : Infinity,
  );

  const isLink = $derived(initialSrc ? isUrl(initialSrc) : false);

  const uploadProvider = getAllContexts().get("uploadProvider");
  const downloadMutationOptions = uploadProvider?.downloadMutationOptions as
    | DownloadMutationOptions
    | undefined;
  invariant(downloadMutationOptions, "Download mutation options not found");
  const downloadMutation = createMutation(() => downloadMutationOptions);

  const onDownload = async () => {
    const data = await downloadMutation.mutateAsync(initialSrc);
    const a = document.createElement("a");
    a.href = data.url;
    a.download = data.fileName;
    a.click();
  };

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
    minWidth: MIN_IMAGE_WIDTH,
    minHeight: MIN_IMAGE_HEIGHT,
    maxWidth: containerMaxWidth > 0 ? containerMaxWidth : maxWidth,
  }));

  const shouldMerge = $derived(dragResize.currentWidth <= 180);

  const handleImageLoad = (ev: Event) => {
    const img = ev.target as HTMLImageElement;
    const naturalWidth = img.naturalWidth || img.width;
    const naturalHeight = img.naturalHeight || img.height;

    const initialDisplayWidth = initialWidth ?? Math.round(naturalWidth / 2);
    const initialDisplayHeight = initialHeight ?? Math.round(naturalHeight / 2);

    modifiedHeight = initialDisplayHeight;
    modifiedWidth = initialDisplayWidth;
    imageStatus = "loaded";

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
</script>

<NodeViewWrapper
  bind:element={containerRef}
  data-drag-handle
  class="relative text-center leading-none"
>
  <div
    class="group/node-image relative rounded-md object-contain p-2"
    style={`max-width: min(${maxWidth}px, 100%); width: ${dragResize.currentWidth}px; max-height: ${MAX_IMAGE_HEIGHT}px; aspect-ratio: ${imageWidth} / ${imageHeight};`}
  >
    <div
      class={cn("relative inline-flex cursor-default flex-col items-center gap-2 rounded", {
        "outline outline-2 outline-offset-1 outline-primary": selected || dragResize.isResizing,
      })}
    >
      <div>
        <div class="relative">
          {#if imageStatus === "error"}
            <div class="absolute inset-0 flex flex-col items-center justify-center">
              <Info class="size-8 text-destructive" />
              <p class="mt-2 text-sm text-muted-foreground">Failed to load image</p>
            </div>
          {/if}

          {#if showBlurhash}
            <div class="absolute inset-0 overflow-hidden">
              <BlurhashCanvas
                hash={blurhash}
                show={showBlurhash}
                width={dragResize.currentWidth}
                height={dragResize.currentHeight}
                class="rounded object-contain"
              />
            </div>
          {/if}

          <Zoom is_zoomed={imageState.isZoomed} on_zoom_change={onViewClick}>
            <img
              class={cn("h-auto rounded object-contain transition-shadow", {
                "opacity-0": imageStatus !== "loaded",
              })}
              style={`max-width: min(100%, ${maxWidth}px); min-width: ${MIN_IMAGE_WIDTH}px; max-height: ${MAX_IMAGE_HEIGHT}px;`}
              width={dragResize.currentWidth}
              height={dragResize.currentHeight}
              src={imageSrc}
              onerror={onImageError}
              onload={handleImageLoad}
              alt={node.attrs.alt || ""}
              title={node.attrs.title || ""}
              id={node.attrs.id}
            >
          </Zoom>

          {#if editor.isEditable && imageStatus === "loaded"}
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

          {#if imageStatus === "error"}
            <ActionWrapper>
              <ActionButton tooltip="Remove image" onclick={onRemoveImg}>
                <Trash className="size-4" />
              </ActionButton>
            </ActionWrapper>
          {/if}

          {#if !dragResize.isResizing && imageStatus === "loaded"}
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
