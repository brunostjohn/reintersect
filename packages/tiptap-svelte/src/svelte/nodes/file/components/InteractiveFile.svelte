<script lang="ts">
  import { Download, FileText, Link2 } from "@lucide/svelte/icons";
  import { m } from "@reintersect/copy/messages";
  import { AsyncActionButton, cn, useActionFeedback } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { DEV } from "esm-env";
  import { getContext } from "svelte";
  import { toast } from "svelte-sonner";
  import {
    UPLOAD_PROVIDER_CONTEXT_KEY,
    type UploadProviderContext,
  } from "#svelte/nodes/file/uploadProviderContext.ts";
  import { formatFileSize } from "#svelte/nodes/file/utils.ts";
  import { useRichContentActions } from "#svelte/richContentActions.ts";
  import { invariant } from "#svelte/utils.ts";
  import { COPY_FILE_LINK_TOOLTIPS, DOWNLOAD_FILE_TOOLTIPS } from "./actionFeedback";

  interface Props {
    id?: string;
    title: string;
    size?: number;
    type?: string;
    file?: string;
    selected?: boolean;
    editable?: boolean;
  }

  const {
    id,
    title = m.editor_file_default_title(),
    size = 0,
    type,
    file,
    selected = false,
    editable = false,
  }: Props = $props();

  const uploadProvider = getContext<UploadProviderContext | undefined>(UPLOAD_PROVIDER_CONTEXT_KEY);
  invariant(uploadProvider, "Upload provider context not found");
  const downloadMutation = createMutation(() => uploadProvider.downloadMutationOptions);
  const copyLinkMutation = createMutation(() => uploadProvider.copyLinkMutationOptions);
  let reusableShareUrl: string | undefined;

  const getShareUrl = async (fileId: string) => {
    if (reusableShareUrl) return reusableShareUrl;

    const data = await copyLinkMutation.mutateAsync(fileId);
    reusableShareUrl = data.shareUrl;
    return data.shareUrl;
  };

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

  const contextActions = useRichContentActions(() => {
    const actions = [
      {
        id: "file.download",
        label: m.editor_file_download(),
        icon: Download,
        enabled: Boolean(file || id) && !downloadFeedback.running,
        execute: () => downloadFeedback.run(onDownload),
      },
    ];

    if (id && !editable) {
      actions.push({
        id: "file.copy-share-link",
        label: m.editor_file_copy_share_link(),
        icon: Link2,
        enabled: !copyLinkFeedback.running,
        execute: () => copyLinkFeedback.run(onCopyLink),
      });
    }

    return actions;
  });

  const downloadFromUrl = async () => {
    if (!id) return;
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

<div class="relative w-full max-w-md p-2 leading-none" {@attach contextActions}>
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
  ></file>
  <div
    contenteditable="false"
    data-rei-copy-ignore
    class={cn(
      "group/node-file flex items-center gap-3 rounded-lg border border-border bg-muted/50 px-3 py-2",
      { "outline outline-2 outline-primary": selected }
    )}
  >
    <FileText class="file-icon size-4 shrink-0 text-muted-foreground" />

    <div class="flex min-w-0 flex-1 flex-col items-start gap-0.5">
      <div class="file-name w-full truncate text-left text-sm">{title}</div>

      <div class="file-size text-xs text-muted-foreground">{fileSize}</div>
    </div>

    <div class="ml-auto flex shrink-0 flex-row gap-1 pl-2">
      <AsyncActionButton
        feedback={downloadFeedback}
        run={onDownload}
        aria-label={m.editor_file_download()}
      >
        <Download class="size-4" />
      </AsyncActionButton>

      {#if !!id && !editable}
        <AsyncActionButton
          feedback={copyLinkFeedback}
          run={onCopyLink}
          aria-label={m.editor_file_copy_link()}
        >
          <Link2 class="size-4" />
        </AsyncActionButton>
      {/if}
    </div>
  </div>
</div>
