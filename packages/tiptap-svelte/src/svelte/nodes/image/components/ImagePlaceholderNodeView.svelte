<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import { LoaderCircle, RefreshCcw, XCircle } from "@lucide/svelte/icons";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { createMutation } from "@tanstack/svelte-query";
  import { DEV } from "esm-env";
  import { getContext, onDestroy, untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import {
    UPLOAD_PROVIDER_CONTEXT_KEY,
    type UploadProviderContext,
    type UploadVariables,
  } from "#svelte/nodes/file/uploadProviderContext.ts";
  import { blurhashImageFile, updateImageMetadata } from "#svelte/nodes/image/utils.ts";
  import { invariant } from "#svelte/utils.ts";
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

  const { node, selected, editor, getPos }: NodeViewProps = $props();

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

  const uploadProvider = getContext<UploadProviderContext | undefined>(UPLOAD_PROVIDER_CONTEXT_KEY);
  invariant(uploadProvider, "Upload provider context not found");
  const uploadFile = uploadProvider.uploadMutationOptions.mutationFn;
  invariant(uploadFile, "Upload mutation function not found");
  const uploadController = new AbortController();
  onDestroy(() => uploadController.abort());

  let isPreparing = $state(true);
  const uploadMutation = createMutation(() => ({
    ...uploadProvider.uploadMutationOptions,
    mutationFn: async (variables: UploadVariables, context) => {
      isPreparing = true;
      uploadController.signal.throwIfAborted();
      const blur =
        blurhash && width && height
          ? { hash: blurhash, width, height }
          : await blurhashImageFile(variables.file);
      uploadController.signal.throwIfAborted();
      updateImageMetadata({
        editor,
        getPos,
        attributes: {
          blurhash: blur?.hash ?? null,
          width: blur?.width ?? null,
          height: blur?.height ?? null,
        },
      });
      isPreparing = false;

      const result = await uploadFile(variables, context);
      return { ...result, blur };
    },
  }));

  const getFile = (): File | undefined =>
    editor.storage.fileHandler?.pendingFiles.get(placeholderId);

  const cleanupPreview = () => {
    if (previewUrl?.startsWith("blob:")) {
      URL.revokeObjectURL(previewUrl);
    }
  };

  const upload = (file: File) =>
    uploadMutation.mutate(
      { file, abortSignal: uploadController.signal },
      {
        onSuccess: ({ id, blur }) => {
          editor.storage.fileHandler?.pendingFiles.delete(placeholderId);
          cleanupPreview();
          editor.commands.replaceImagePlaceholder(placeholderId, {
            id,
            title,
            src: id,
            blurhash: blur?.hash,
            width: blur?.width ?? realWidth,
            height: blur?.height ?? realHeight,
          });
        },
        onError: (error) => {
          toast.error(m.editor_image_upload_failed(), {
            description: DEV ? error.message : m.editor_image_upload_failed(),
          });
        },
      },
    );

  $effect(() => {
    untrack(() => {
      if (!editor.isEditable) return;
      const file = getFile();
      if (!file) {
        toast.error(m.editor_image_upload_state_lost(), {
          description: title,
        });
        return;
      }
      upload(file);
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
          <span class="text-sm font-medium" role="status">
            {isPreparing ? m.editor_image_preparing() : m.editor_upload_uploading()}
          </span>
        </div>
      {:else if uploadMutation.isError}
        <div
          class="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/40 text-white"
        >
          <XCircle class="size-8 text-red-400" />
          <span class="text-sm font-medium">{m.common_status_upload_failed()}</span>
          <ActionButton onclick={onRetry} tooltip={m.editor_upload_retry()}>
            <RefreshCcw class="size-4" />
          </ActionButton>
        </div>
      {/if}
    </div>
  </div>
</NodeViewWrapper>
