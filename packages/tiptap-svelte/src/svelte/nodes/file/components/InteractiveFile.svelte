<script lang="ts">
  import type {
    CodeFilePreviewBlock,
    FilePreviewGallery,
    FilePreviewSource,
    FilePreviewUrls,
  } from "@reintersect/ui/file-preview";
  import { Download, Link2 } from "@lucide/svelte/icons";
  import { m } from "@reintersect/copy/messages";
  import AsyncActionButton from "@reintersect/ui/components/AsyncActionButton";
  import { FilePreview, storedTextPreview } from "@reintersect/ui/file-preview";
  import { useActionFeedback } from "@reintersect/ui/useActionFeedback";
  import { cn } from "@reintersect/ui/utils";
  import { createMutation } from "@tanstack/svelte-query";
  import { DEV } from "esm-env";
  import { toast } from "svelte-sonner";
  import InteractiveCodeBlock from "#svelte/nodes/codeBlock/InteractiveCodeBlock.svelte";
  import { useMediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
  import { useRichContentActions } from "#svelte/richContentActions.ts";
  import { COPY_FILE_LINK_TOOLTIPS, DOWNLOAD_FILE_TOOLTIPS } from "./actionFeedback";

  interface Props {
    id?: string;
    title: string;
    size?: number;
    type?: string;
    file?: string;
    selected?: boolean;
    editable?: boolean;
    urls?: FilePreviewUrls;
    previewGallery?: FilePreviewGallery;
    pages?: number | null;
    preview?: string | null;
    live?: boolean;
    source?: FilePreviewSource;
  }

  const {
    id,
    title = m.editor_file_default_title(),
    size = 0,
    type,
    file,
    selected = false,
    editable = false,
    urls,
    previewGallery,
    pages,
    preview,
    live = true,
    source = "read_only",
  }: Props = $props();

  const downloads = useMediaAdapter()?.downloads;
  const downloadMutation = createMutation(() => ({ ...downloads?.file }));
  const copyLinkMutation = createMutation(() => ({ ...downloads?.copyLink }));
  let reusableShareUrl: string | undefined;

  const canOfferDownload = $derived(Boolean(file) || downloads !== undefined);
  const downloadable = $derived(Boolean(file) || (Boolean(id) && downloads !== undefined));
  const canCopyLink = $derived(Boolean(id) && !editable && downloads?.copyLink !== undefined);

  const getShareUrl = async (fileId: string) => {
    if (reusableShareUrl) return reusableShareUrl;

    const data = await copyLinkMutation.mutateAsync(fileId);
    reusableShareUrl = data.shareUrl;
    return data.shareUrl;
  };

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
    try {
      // Safari only permits clipboard writes that start synchronously inside the
      // user gesture; a promise-backed ClipboardItem defers just the payload, so
      // the write survives the network round-trip that mints the link.
      if (typeof ClipboardItem !== "undefined") {
        const shareUrl = getShareUrl(id).then((url) => new Blob([url], { type: "text/plain" }));
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": shareUrl })]);
      } else {
        await navigator.clipboard.writeText(await getShareUrl(id));
      }
    } catch (error) {
      toast.error(m.editor_file_copy_link_failed(), {
        description:
          DEV && error instanceof Error ? error.message : m.editor_file_copy_link_failed(),
      });
      throw error;
    }
  };

  const contextActions = useRichContentActions(() => [
    ...(canOfferDownload
      ? [
          {
            id: "file.download",
            label: m.editor_file_download(),
            icon: Download,
            enabled: downloadable && !downloadFeedback.running,
            execute: () => downloadFeedback.run(onDownload),
          },
        ]
      : []),
    ...(canCopyLink
      ? [
          {
            id: "file.copy-share-link",
            label: m.editor_file_copy_share_link(),
            icon: Link2,
            enabled: !copyLinkFeedback.running,
            execute: () => copyLinkFeedback.run(onCopyLink),
          },
        ]
      : []),
  ]);

  const downloadFromUrl = async () => {
    if (!(id && downloads)) return;
    await downloadMutation.mutateAsync(id, {
      onSuccess: (data) => {
        downloadFile(data.url, data.fileName);
      },
      onError: (error) => {
        toast.error(m.editor_file_download_failed(), {
          description: DEV ? error.message : m.editor_file_download_failed(),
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

<div class="relative w-full py-2 leading-none" {@attach contextActions}>
  <!-- Hidden canonical form for the copy interceptor: the visible card is scrubbed
       from clipboard payloads (data-rei-copy-ignore) and this element, matching the
       File extension's parseHTML, makes copied attachments paste as real file nodes. -->
  <file
    hidden
    data-id={id}
    data-title={title}
    data-size={size}
    data-type={type}
    data-file={file}
    data-pages={pages}
    data-preview={preview}
  ></file>
  <div
    contenteditable="false"
    data-rei-copy-ignore
    class={cn("group/node-file w-full rounded-lg", {
      "outline outline-2 outline-primary": selected,
    })}
  >
    <FilePreview
      id={id ?? ""}
      fileName={title}
      mimeType={type ?? ""}
      size={size ?? 0}
      pageCount={pages}
      textPreview={storedTextPreview(preview, size ?? 0)}
      urls={urls ?? { inline: "", content: "direct" }}
      source={editable ? "editor" : source}
      {live}
      gallery={previewGallery}
      available={urls !== undefined}
    >
      {#snippet actions()}
        {#if canOfferDownload}
          <AsyncActionButton
            feedback={downloadFeedback}
            run={onDownload}
            aria-label={m.editor_file_download()}
          >
            <Download class="size-4" />
          </AsyncActionButton>
        {/if}

        {#if canCopyLink}
          <AsyncActionButton
            feedback={copyLinkFeedback}
            run={onCopyLink}
            aria-label={m.editor_file_copy_link()}
          >
            <Link2 class="size-4" />
          </AsyncActionButton>
        {/if}
      {/snippet}
      {#snippet code(block: CodeFilePreviewBlock)}
        <InteractiveCodeBlock
          language={block.language}
          content={block.content}
          file={{ name: block.fileName, size: block.sizeLabel }}
          actions={block.actions}
        />
      {/snippet}
    </FilePreview>
  </div>
</div>
