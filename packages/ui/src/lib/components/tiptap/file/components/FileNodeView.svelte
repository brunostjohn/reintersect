<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import { DEV } from "esm-env";
  import { toast } from "svelte-sonner";
  import FileActions from "$lib/components/tiptap/file/components/FileActions.svelte";
  import { formatFileSize } from "$lib/components/tiptap/file/utils";
  import NodeViewWrapper from "$lib/components/tiptap/NodeViewWrapper.svelte";
  import { cn } from "$lib/utils";

  const { node, selected }: NodeViewProps = $props();

  const { title, file } = $derived(node.attrs) as {
    title: string;
    file: string;
  };

  const fileSize = $derived(formatFileSize(file.length));

  const handleImageUrl = async (src: string) => {
    const response = await fetch(src);
    if (!response.ok) throw new Error("Failed to fetch image");
    const blob = await response.blob();
    const [, extension] = blob.type.split(/\/|\+/);
    return { blob, extension };
  };

  const fetchFileBlob = async (src: string) =>
    src.startsWith("data:") ? handleDataUrl(src) : handleImageUrl(src);

  const handleDataUrl = (src: string) => {
    const [header, base64Data] = src.split(",");
    const [, mimeType] = header.split(":");
    const [cleanMimeType] = mimeType.split(";");
    const [, extension] = cleanMimeType.split("/");
    const byteCharacters = atob(base64Data);
    const byteArray = new Uint8Array(byteCharacters.length);

    for (let i = 0; i < byteCharacters.length; i++) {
      byteArray[i] = byteCharacters.charCodeAt(i);
    }

    const blob = new Blob([byteArray], { type: mimeType });
    return { blob, extension };
  };

  const savefile = (blob: Blob, name: string, extension: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${name}.${extension}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const onDownload = async () => {
    try {
      const { blob, extension } = await fetchFileBlob(file);
      await savefile(blob, title || "download", extension);
      toast.success("File downloaded successfully");
    } catch (error) {
      if (error instanceof Error) {
        toast.error(DEV ? error.message : "Failed to download file");
      }
    }
  };

  const onCopyLink = () => {
    toast.error("Copy link action is not implemented yet");
  };
</script>

<NodeViewWrapper class="relative w-fit text-center leading-none">
  <div
    contenteditable="false"
    class={cn(
      "group/node-file flex items-center rounded-lg border border-gray-300 bg-gray-100 p-2 pl-4 pr-4 dark:border-gray-700 dark:bg-gray-800",
      {
        "outline outline-2 outline-offset-1 outline-primary": selected,
      }
    )}
  >
    <FileActions isLink={false} {onDownload} {onCopyLink} />

    <div class="file-icon mr-4">📄</div>

    <div class="flex flex-col items-start gap-1">
      <div class="file-name">{title}</div>

      <div class="file-size text-xs text-muted-foreground">{fileSize}</div>
    </div>
  </div>
</NodeViewWrapper>
