<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import type { UploadMutationOptions } from "@/svelte/nodes/file/fileHandler";
  import { FileText, LoaderCircle, RefreshCcw, XCircle } from "@lucide/svelte/icons";
  import { cn } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { DEV } from "esm-env";
  import { getAbortSignal, untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import NodeViewWrapper from "@/lib/svelte/NodeViewWrapper.svelte";
  import { invariant } from "@/svelte/utils";
  import ActionButton from "./ActionButton.svelte";

  const { node, selected, editor }: NodeViewProps = $props();

  const { id, title, type, size } = $derived(node.attrs) as {
    id: string;
    title: string;
    type: string;
    size: number;
  };

  // svelte-ignore state_referenced_locally
  const fileHandlerExt = editor.extensionManager.extensions.find((e) => e.name === "fileHandler");
  const mutationOptions = fileHandlerExt?.options?.uploadMutationOptions as
    | UploadMutationOptions
    | undefined;
  invariant(mutationOptions, "Upload mutation options not found");
  const uploadMutation = createMutation(() => mutationOptions);

  const getFile = () => editor.storage.fileHandler?.pendingFiles.get(id);

  const upload = (file: File, abortSignal?: AbortSignal) =>
    uploadMutation.mutate(
      { file, abortSignal },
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

  $effect(() => {
    untrack(() => {
      if (!editor.isEditable) return;
      const file = getFile();

      if (!file) {
        toast.error("Upload state lost — please re-add the file", {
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

<NodeViewWrapper class="relative w-full max-w-md p-2 leading-none">
  <div
    contenteditable="false"
    class={cn(
      "group/node-file flex items-center gap-3 rounded-lg border border-border bg-muted/50 px-3 py-2",
      {
        "outline outline-2 outline-offset-1 outline-primary": selected,
        "outline outline-2 outline-offset-1 outline-red-500": uploadMutation.isError,
      }
    )}
  >
    <FileText class="file-icon size-4 shrink-0 text-muted-foreground" />

    <div class="flex min-w-0 flex-1 flex-col items-start gap-0.5">
      <div class="file-name w-full truncate text-left text-sm">{title}</div>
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

    <div class="ml-auto flex shrink-0 flex-row gap-1 pl-2">
      {#if uploadMutation.isError}
        <ActionButton onclick={onRetry} tooltip="Retry upload">
          <RefreshCcw class="size-4" />
        </ActionButton>
      {/if}
    </div>
  </div>
</NodeViewWrapper>
