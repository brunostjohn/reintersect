<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import type { UploadMutationOptions } from "@/svelte/nodes/file/fileHandler";
  import { LoaderCircle, RefreshCcw, XCircle } from "@lucide/svelte/icons";
  import { cn } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { DEV } from "esm-env";
  import { getAbortSignal, untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import NodeViewWrapper from "@/lib/svelte/NodeViewWrapper.svelte";
  import { invariant } from "@/svelte/utils";
  import {
    getPreferredImageDimensions,
    MAX_IMAGE_HEIGHT,
    MIN_IMAGE_HEIGHT,
    MIN_IMAGE_WIDTH,
  } from "../extension";
  import ActionButton from "./ActionButton.svelte";

  interface ImagePlaceholderAttributes {
    id: string;
    title: string;
    type: string;
    size: number;
    previewUrl: string;
    blurhash: string | null;
    width: number | null;
    height: number | null;
  }

  const { node, selected, editor }: NodeViewProps = $props();

  const {
    id: placeholderId,
    title,
    previewUrl,
    blurhash,
    width,
    height,
  } = $derived(node.attrs) as ImagePlaceholderAttributes;

  const realWidth = $derived(Math.round((width ?? 0) / 2) || MIN_IMAGE_WIDTH);
  const realHeight = $derived(Math.round((height ?? 0) / 2) || MIN_IMAGE_HEIGHT);
  const imageLayout = $derived(
    getPreferredImageDimensions({ width: realWidth, height: realHeight }),
  );

  // svelte-ignore state_referenced_locally
  const fileHandlerExt = editor.extensionManager.extensions.find((e) => e.name === "fileHandler");
  const mutationOptions = fileHandlerExt?.options?.uploadMutationOptions as
    | UploadMutationOptions
    | undefined;
  invariant(mutationOptions, "Upload mutation options not found");
  const uploadMutation = createMutation(() => mutationOptions);

  const getFile = (): File | undefined =>
    editor.storage.fileHandler?.pendingFiles.get(placeholderId);

  const cleanupPreview = () => {
    if (previewUrl?.startsWith("blob:")) {
      URL.revokeObjectURL(previewUrl);
    }
  };

  const upload = (file: File, abortSignal?: AbortSignal) =>
    uploadMutation.mutate(
      { file, abortSignal },
      {
        onSuccess: ({ id }) => {
          editor.commands.replaceImagePlaceholder(placeholderId, {
            id,
            title,
            src: id,
            blurhash: blurhash ?? undefined,
            width: width ?? realWidth,
            height: height ?? realHeight,
          });
          editor.storage.fileHandler?.pendingFiles.delete(placeholderId);
          cleanupPreview();
        },
        onError: (error) => {
          toast.error("Failed to upload image", {
            description: DEV ? error.message : "Failed to upload image",
          });
        },
      },
    );

  $effect(() => {
    untrack(() => {
      if (!editor.isEditable) return;
      const file = getFile();
      if (!file) {
        toast.error("Upload state lost — please re-add the image", {
          description: title,
        });
        return;
      }
      upload(file, getAbortSignal());
    });
  });

  const onRetry = () => {
    const file = getFile();
    if (!file) return;
    upload(file);
  };
</script>

<NodeViewWrapper class="relative flex justify-center p-2 text-center leading-none">
  <div
    contenteditable="false"
    class={cn(
      "group/node-image-placeholder flex flex-col items-center overflow-hidden rounded-lg border border-gray-300 bg-gray-100 dark:border-gray-700 dark:bg-gray-800",
      {
        "outline outline-2 outline-offset-1 outline-primary": selected,
        "outline outline-2 outline-offset-1 outline-red-500": uploadMutation.isError,
      }
    )}
    style={`width: min(${imageLayout.preferredWidth}px, 100%); max-height: ${MAX_IMAGE_HEIGHT}px; aspect-ratio: ${realWidth} / ${realHeight};`}
  >
    <div class="relative flex size-full items-center justify-center bg-gray-200 dark:bg-gray-700">
      {#if previewUrl}
        <img
          src={previewUrl}
          alt={title}
          width={imageLayout.preferredWidth}
          height={imageLayout.preferredHeight}
          class="size-full object-contain"
        >
      {/if}
      {#if uploadMutation.isPending}
        <div
          class="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/40 text-white"
        >
          <LoaderCircle class="size-8 animate-spin" />
          <span class="text-sm font-medium">Uploading...</span>
        </div>
      {:else if uploadMutation.isError}
        <div
          class="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/40 text-white"
        >
          <XCircle class="size-8 text-red-400" />
          <span class="text-sm font-medium">Upload failed</span>
          <ActionButton onclick={onRetry} tooltip="Retry upload">
            <RefreshCcw class="size-4" />
          </ActionButton>
        </div>
      {/if}
    </div>
  </div>
</NodeViewWrapper>
