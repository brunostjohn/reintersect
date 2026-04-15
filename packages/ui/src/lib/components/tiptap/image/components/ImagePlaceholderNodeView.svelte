<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import type { UploadMutationOptions } from "$lib/components/tiptap/file/fileHandler";
  import { LoaderCircle, RefreshCcw, XCircle } from "@lucide/svelte/icons";
  import { createMutation } from "@tanstack/svelte-query";
  import { DEV } from "esm-env";
  import { onDestroy, onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import NodeViewWrapper from "$lib/components/tiptap/NodeViewWrapper.svelte";
  import ActionButton from "$lib/components/tiptap/SvelteRenderer/nodes/InteractiveFile/ActionButton.svelte";
  import { invariant } from "$lib/components/tiptap/utils";
  import { cn } from "$lib/utils";
  import { MIN_IMAGE_HEIGHT, MIN_IMAGE_WIDTH } from "../extension";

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

  const fileHandlerExt = editor.extensionManager.extensions.find((e) => e.name === "fileHandler");
  const mutationOptions = fileHandlerExt?.options?.uploadMutationOptions as
    | UploadMutationOptions
    | undefined;
  invariant(mutationOptions, "Upload mutation options not found");
  const uploadMutation = createMutation(() => mutationOptions);

  let abortController: AbortController | null = null;

  const getFile = (): File | undefined =>
    editor.storage.fileHandler?.pendingFiles.get(placeholderId);

  const cleanupPreview = () => {
    if (previewUrl?.startsWith("blob:")) {
      URL.revokeObjectURL(previewUrl);
    }
  };

  const upload = (file: File) => {
    abortController = new AbortController();
    return uploadMutation.mutate(
      { file, abortSignal: abortController.signal },
      {
        onSuccess: ({ id }) => {
          editor.commands.replaceImagePlaceholder(placeholderId, {
            id,
            title,
            src: id,
            blurhash: blurhash ?? undefined,
            width: realWidth,
            height: realHeight,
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
  };

  onMount(() => {
    // Read-only renderers shouldn't drive uploads or react to missing state —
    // only the editable instance owns the placeholder lifecycle.
    if (!editor.isEditable) return;
    const file = getFile();
    if (!file) {
      toast.error("Upload state lost — please re-add the image", {
        description: title,
      });
      editor.commands.deleteImagePlaceholder(placeholderId);
      return;
    }
    upload(file);
  });

  onDestroy(() => {
    abortController?.abort();
    if (editor.isEditable) {
      editor.storage.fileHandler?.pendingFiles.delete(placeholderId);
      cleanupPreview();
    }
  });

  const onRetry = () => {
    const file = getFile();
    if (!file) return;
    upload(file);
  };
</script>

<NodeViewWrapper class="relative w-fit p-2 text-center leading-none">
  <div
    contenteditable="false"
    class={cn(
      "group/node-image-placeholder flex flex-col items-center overflow-hidden rounded-lg border border-gray-300 bg-gray-100 dark:border-gray-700 dark:bg-gray-800",
      {
        "outline outline-2 outline-offset-1 outline-primary": selected,
        "outline outline-2 outline-offset-1 outline-red-500": uploadMutation.isError,
      }
    )}
  >
    <div
      class="relative flex aspect-video w-full items-center justify-center bg-gray-200 dark:bg-gray-700"
    >
      {#if previewUrl}
        <img
          src={previewUrl}
          alt={title}
          width={realWidth}
          height={realHeight}
          class="object-contain"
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
