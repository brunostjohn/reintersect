<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import { toast } from "svelte-sonner";
  import { cn } from "@reintersect/ui";
  import NodeViewWrapper from "../../NodeViewWrapper.svelte";
  import { formatFileSize } from "../utils";
  import FileActions from "./FileActions.svelte";
  import { dev } from "$app/environment";

  const { node, selected }: NodeViewProps = $props();

  const { title, file } = $derived(node.attrs) as {
    title: string;
    file: string;
  };

  const fileSize = $derived(formatFileSize(file.length));

  const handleImageUrl = async (src: string): Promise<{ blob: Blob; extension: string }> => {
    const response = await fetch(src);
    if (!response.ok) throw new Error("Failed to fetch image");
    const blob = await response.blob();
    const extension = blob.type.split(/\/|\+/)[1];
    return { blob, extension };
  };

  const fetchFileBlob = async (src: string): Promise<{ blob: Blob; extension: string }> =>
    src.startsWith("data:") ? handleDataUrl(src) : handleImageUrl(src);

  const handleDataUrl = (src: string): { blob: Blob; extension: string } => {
    const [header, base64Data] = src.split(",");
    const mimeType = header.split(":")[1].split(";")[0];
    const extension = mimeType.split("/")[1];
    const byteCharacters = atob(base64Data);
    const byteArray = new Uint8Array(byteCharacters.length);
    // eslint-disable-next-line no-plusplus
    for (let i = 0; i < byteCharacters.length; i++) {
      byteArray[i] = byteCharacters.charCodeAt(i);
    }
    const blob = new Blob([byteArray], { type: mimeType });
    return { blob, extension };
  };

  const savefile = async (blob: Blob, name: string, extension: string): Promise<void> => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${name}.${extension}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const onDownload = async (): Promise<void> => {
    try {
      const { blob, extension } = await fetchFileBlob(file);
      await savefile(blob, title || "download", extension);
      toast.success("File downloaded successfully");
    } catch (error) {
      const err = error as Error;
      toast.error(dev ? err.message : "Failed to download file");
    }
  };
</script>

<NodeViewWrapper class="relative w-fit text-center leading-none">
  <div
    contenteditable="false"
    class={cn(
      "group/node-file flex items-center rounded-lg border border-gray-300 bg-gray-100 p-2 dark:border-gray-700 dark:bg-gray-800",
      {
        "outline outline-2 outline-offset-1 outline-primary": selected,
      }
    )}
  >
    <FileActions isLink={false} {onDownload} />

    <div class="file-icon mr-2">📄</div>

    <div class="flex flex-col items-start">
      <div class="file-name">{title}</div>

      <div class="file-size">
        {fileSize}
      </div>
    </div>
  </div>
</NodeViewWrapper>
