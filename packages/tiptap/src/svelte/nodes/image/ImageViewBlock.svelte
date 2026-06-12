<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import type { DownloadMutationOptions } from "@/svelte/nodes/file/fileHandler";
  import Info from "@lucide/svelte/icons/info";
  import Trash from "@lucide/svelte/icons/trash";
  import { BlurhashCanvas, cn } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { getAllContexts } from "svelte";
  import NodeViewWrapper from "@/lib/svelte/NodeViewWrapper.svelte";
  import { getAssetUrl } from "@/svelte/nodes/utils";
  import { invariant } from "@/svelte/utils";
  import { ActionButton, ActionWrapper, ImageActions } from "./components";
  import {
    getPreferredImageDimensions,
    IMAGE_ACTIONS_MERGE_WIDTH,
    MAX_IMAGE_HEIGHT,
    MAX_IMAGE_WIDTH,
    MIN_IMAGE_HEIGHT,
    MIN_IMAGE_WIDTH,
  } from "./extension";
  import { isUrl } from "./utils";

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

  // Uploaded images store a bare file id in node.attrs.src — copying needs the
  // resolved asset URL the <img> actually renders, not the raw id.
  const onCopy = () => imageSrc && editor.commands.copyImage({ src: imageSrc });
  const onCopyLink = () => imageSrc && editor.commands.copyLink({ src: imageSrc });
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
  const imageLayout = $derived(
    getPreferredImageDimensions({ width: imageWidth, height: imageHeight }),
  );
  const renderedImageWidth = $derived(Math.min(imageLayout.preferredWidth, boundedContainerWidth));

  const handleImageLoad = (ev: Event) => {
    const img = ev.target as HTMLImageElement;
    const loadedNaturalWidth = img.naturalWidth || img.width;
    const loadedNaturalHeight = img.naturalHeight || img.height;

    naturalHeight = loadedNaturalHeight;
    naturalWidth = loadedNaturalWidth;
    imageStatus = "loaded";

    if (!(initialWidth && initialHeight)) {
      updateAttributes({
        width: loadedNaturalWidth,
        height: loadedNaturalHeight,
        alt: img.alt,
        title: img.title,
      });
    }
  };
</script>

<NodeViewWrapper
  bind:element={containerRef}
  data-drag-handle
  class="relative flex justify-center text-center leading-none"
>
  <div
    class="group/node-image relative rounded-md object-contain p-2"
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
              <p class="mt-2 text-sm text-muted-foreground">Failed to load image</p>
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

          <img
            class={cn("size-full rounded object-contain transition-shadow", {
              "opacity-0": imageStatus !== "loaded",
            })}
            style={`min-width: min(${MIN_IMAGE_WIDTH}px, 100%); max-height: ${MAX_IMAGE_HEIGHT}px;`}
            width={imageWidth}
            height={imageHeight}
            src={imageSrc}
            onerror={onImageError}
            onload={handleImageLoad}
            alt={node.attrs.alt || ""}
            title={node.attrs.title || ""}
            id={node.attrs.id}
          >

          {#if imageStatus === "error"}
            <ActionWrapper>
              <ActionButton tooltip="Remove image" onclick={onRemoveImg}>
                <Trash className="size-4" />
              </ActionButton>
            </ActionWrapper>
          {/if}

          {#if imageStatus === "loaded"}
            <ImageActions
              shouldMerge={renderedImageWidth <= IMAGE_ACTIONS_MERGE_WIDTH}
              {isLink}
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
