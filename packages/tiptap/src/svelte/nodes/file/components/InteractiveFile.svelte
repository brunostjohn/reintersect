<script lang="ts">
  import type { DownloadMutationOptions } from "@/svelte/nodes/file/fileHandler";
  import { Download, Link2 } from "@lucide/svelte/icons";
  import { AsyncActionButton, cn, useActionFeedback } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { DEV } from "esm-env";
  import { getAllContexts } from "svelte";
  import { toast } from "svelte-sonner";
  import { formatFileSize } from "@/svelte/nodes/file/utils";
  import { invariant } from "@/svelte/utils";
  import { COPY_FILE_LINK_TOOLTIPS, DOWNLOAD_FILE_TOOLTIPS } from "./actionFeedback";

  interface Props {
    id?: string;
    title: string;
    size?: number;
    type?: string;
    file?: string;
    selected?: boolean;
  }

  const { id, title = "New File", size = 0, type, file, selected = false }: Props = $props();

  const uploadProvider = getAllContexts().get("uploadProvider");
  const downloadMutationOptions = uploadProvider?.downloadMutationOptions as
    | DownloadMutationOptions
    | undefined;
  invariant(downloadMutationOptions, "Download mutation options not found");
  const downloadMutation = createMutation(() => downloadMutationOptions);

  const fileSize = $derived(formatFileSize(size ?? 0));

  const downloadFeedback = useActionFeedback(() => ({
    tooltips: DOWNLOAD_FILE_TOOLTIPS,
  }));

  const copyLinkFeedback = useActionFeedback(() => ({
    tooltips: COPY_FILE_LINK_TOOLTIPS,
  }));

  const onDownload = async () => {
    if (!file) {
      await downloadFromUrl();
    } else {
      await saveFile();
    }
  };

  const onCopyLink = async () => {
    if (!id) return;
    await downloadMutation.mutateAsync(id, {
      onSuccess: (data) => {
        navigator.clipboard.writeText(data.url);
      },
      onError: (error) => {
        toast.error("Failed to copy link", {
          description: DEV ? error.message : "Failed to copy link",
        });
      },
    });
  };

  const downloadFromUrl = async () => {
    if (!id) return;
    await downloadMutation.mutateAsync(id, {
      onSuccess: (data) => {
        downloadFile(data.url, data.fileName);
      },
      onError: (error) => {
        toast.error("Failed to download file", {
          description: DEV ? error.message : "Failed to download file",
        });
      },
    });
  };

  const handleDataUrl = (src: string) => {
    const [header, base64Data] = src.split(",");
    const [, rawMimeType] = header.split(":");
    const [mimeType] = rawMimeType.split(";");
    const [, extension] = mimeType.split("/");
    const byteCharacters = atob(base64Data);
    const byteArray = new Uint8Array(byteCharacters.length);

    for (let i = 0; i < byteCharacters.length; i++) {
      byteArray[i] = byteCharacters.charCodeAt(i);
    }

    const blob = new Blob([byteArray], { type: mimeType });
    return { blob, extension };
  };

  const saveFile = () => {
    if (!file) return;
    const { blob, extension } = handleDataUrl(file);
    const url = URL.createObjectURL(blob);
    downloadFile(url, title ?? `download.${extension}`);
    URL.revokeObjectURL(url);
  };

  const downloadFile = (url: string, fileName: string) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
  };
</script>

<div class="relative w-full max-w-md p-2 leading-none">
  <div
    contenteditable="false"
    class={cn(
      "group/node-file flex items-center rounded-lg border border-gray-300 bg-gray-100 p-2 pl-4 pr-4 dark:border-gray-700 dark:bg-gray-800",
      { "outline outline-2 outline-primary": selected }
    )}
  >
    <div class="file-icon mr-4 shrink-0">📄</div>

    <div class="flex min-w-0 flex-1 flex-col items-start gap-1">
      <div class="file-name break-all text-left">{title}</div>

      <div class="file-size text-xs text-muted-foreground">{fileSize}</div>
    </div>

    <div class="ml-auto flex shrink-0 flex-row gap-1 pl-4">
      <AsyncActionButton feedback={downloadFeedback} run={onDownload}>
        <Download class="size-4" />
      </AsyncActionButton>

      {#if !!id}
        <AsyncActionButton feedback={copyLinkFeedback} run={onCopyLink}>
          <Link2 class="size-4" />
        </AsyncActionButton>
      {/if}
    </div>
  </div>
</div>
