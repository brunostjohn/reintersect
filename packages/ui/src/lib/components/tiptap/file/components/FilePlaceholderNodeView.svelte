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

  const { node, selected, editor }: NodeViewProps = $props();

  const { id, title, type, size } = $derived(node.attrs) as {
    id: string;
    title: string;
    type: string;
    size: number;
  };

  const fileHandlerExt = editor.extensionManager.extensions.find((e) => e.name === "fileHandler");
  const mutationOptions = fileHandlerExt?.options?.uploadMutationOptions as
    | UploadMutationOptions
    | undefined;
  invariant(mutationOptions, "Upload mutation options not found");
  const uploadMutation = createMutation(() => mutationOptions);

  let abortController: AbortController | null = null;

  const getFile = (): File | undefined => editor.storage.fileHandler?.pendingFiles.get(id);

  const upload = (file: File) => {
    abortController = new AbortController();
    return uploadMutation.mutate(
      { file, abortSignal: abortController.signal },
      {
        onSuccess: ({ id: uploadedId }) => {
          toast.success("File uploaded successfully");
          editor.commands.replaceFilePlaceholder(id, {
            id: uploadedId,
            title,
            type,
            size,
          });
          editor.storage.fileHandler?.pendingFiles.delete(id);
        },
        onError: (error) => {
          toast.error("Failed to upload file", {
            description: DEV ? error.message : "Failed to upload file",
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
      // Placeholder rendered without a corresponding pending file (e.g. doc
      // re-hydrated mid-upload). Drop the placeholder so it doesn't sit there
      // forever, and surface what happened.
      toast.error("Upload state lost — please re-add the file", {
        description: title,
      });
      editor.commands.deleteFilePlaceholder(id);
      return;
    }
    upload(file);
  });

  onDestroy(() => {
    abortController?.abort();
    if (editor.isEditable) {
      editor.storage.fileHandler?.pendingFiles.delete(id);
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
      "group/node-file flex items-center rounded-lg border border-gray-300 bg-gray-100 p-2 pl-4 pr-4 dark:border-gray-700 dark:bg-gray-800",
      {
        "outline outline-2 outline-offset-1 outline-primary": selected,
        "outline outline-2 outline-offset-1 outline-red-500": uploadMutation.isError,
      }
    )}
  >
    <div class="file-icon mr-4">📄</div>

    <div class="flex flex-col items-start gap-1">
      <div class="file-name">{title}</div>
      {#if uploadMutation.isPending}
        <div class="flex items-center gap-2 text-xs text-muted-foreground">
          <LoaderCircle class="size-4 animate-spin" />
          <span>Uploading...</span>
        </div>
      {:else if uploadMutation.isError}
        <div class="flex items-center gap-2 text-xs text-muted-foreground">
          <XCircle class="size-4 text-red-500" />
          <span>Failed to upload file</span>
        </div>
      {/if}
    </div>

    <div class="ml-4 flex flex-row gap-1">
      {#if uploadMutation.isError}
        <ActionButton onclick={onRetry} tooltip="Retry upload">
          <RefreshCcw class="size-4" />
        </ActionButton>
      {/if}
    </div>
  </div>
</NodeViewWrapper>
