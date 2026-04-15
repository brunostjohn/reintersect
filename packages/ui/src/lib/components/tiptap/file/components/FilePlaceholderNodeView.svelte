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

  const { node, selected, editor }: NodeViewProps = $props();

  const { title, type, data } = $derived(node.attrs) as {
    title: string;
    type: string;
    data: string;
  };

  const size = $derived(atob(data.split(",")[1] ?? "").length);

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
          toast.success("File uploaded successfully");
          editor.commands.replaceFilePlaceholder(node.attrs.id, {
            id: result.id,
            title: title,
            type: type,
            size: size,
          });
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
    upload(dataUrlToFile(data, title));
  });

  onDestroy(() => {
    abortController?.abort();
  });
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
        <ActionButton onclick={() => upload(dataUrlToFile(data, title))} tooltip="Retry upload">
          <RefreshCcw class="size-4" />
        </ActionButton>
      {/if}
    </div>
  </div>
</NodeViewWrapper>
