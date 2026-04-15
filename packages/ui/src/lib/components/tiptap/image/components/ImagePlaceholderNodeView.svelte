<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import { LoaderCircle, RefreshCcw, XCircle } from "@lucide/svelte/icons";
  import { createMutation } from "@tanstack/svelte-query";
  import { DEV } from "esm-env";
  import { onDestroy, onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import { dataUrlToFile } from "$lib/components/tiptap/image/utils";
  import NodeViewWrapper from "$lib/components/tiptap/NodeViewWrapper.svelte";
  import ActionButton from "$lib/components/tiptap/SvelteRenderer/nodes/InteractiveFile/ActionButton.svelte";
  import { invariant } from "$lib/components/tiptap/utils";
  import { cn } from "$lib/utils";
  import { MIN_IMAGE_HEIGHT, MIN_IMAGE_WIDTH } from "../extension";

  interface ImagePlaceholderAttributes {
    id: string;
    title: string;
    type: string;
    data: string;
    blurhash: string;
    width: number;
    height: number;
  }
  const { node, selected, editor }: NodeViewProps = $props();

  const {
    id: placeholderId,
    title,
    type,
    data,
    blurhash,
    width,
    height,
  } = $derived(node.attrs) as ImagePlaceholderAttributes;

  const realWidth = $derived(Math.round(width / 2) || MIN_IMAGE_WIDTH);
  const realHeight = $derived(Math.round(height / 2) || MIN_IMAGE_HEIGHT);

  const previewSrc = $derived(data);
  const file = $derived(dataUrlToFile(data, title));

  const fileHandlerExt = editor.extensionManager.extensions.find((e) => e.name === "fileHandler");
  const mutationOptions = fileHandlerExt?.options?.uploadMutationOptions;
  invariant(mutationOptions, "Upload mutation options not found");
  const uploadMutation = createMutation(() => mutationOptions);

  let abortController: AbortController | null = null;

  const upload = (file: File) => {
    abortController = new AbortController();
    return uploadMutation.mutate(
      { file, abortSignal: abortController.signal },
      {
        onSuccess: (result: { id: string }) => {
          editor.commands.replaceImagePlaceholder(placeholderId, {
            id: result.id,
            title,
            src: result.id,
            blurhash,
            width: realWidth,
            height: realHeight,
          });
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
    upload(file);
  });

  onDestroy(() => {
    abortController?.abort();
  });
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
      <img
        src={previewSrc}
        alt={title}
        width={realWidth}
        height={realHeight}
        class="object-contain"
      >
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
          <ActionButton onclick={() => upload(file)} tooltip="Retry upload">
            <RefreshCcw class="size-4" />
          </ActionButton>
        </div>
      {/if}
    </div>
  </div>
</NodeViewWrapper>
