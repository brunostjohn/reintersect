<script lang="ts">
  import type {
    CodeFilePreviewBlock,
    DocumentPageImageOptions,
    FilePreviewSource,
    FilePreviewUrls,
    FilePreviewVariant,
  } from "@reintersect/ui/file-preview";
  import type { MessageAttachmentView } from "$lib/components/agents/model";
  import DownloadIcon from "@lucide/svelte/icons/download";
  import { m } from "@reintersect/copy/messages";
  import {
    attachmentFileUrl,
    attachmentPageUrl,
    attachmentThumbSrcSet,
    attachmentThumbUrl,
    attachmentViewerUrl,
    InteractiveCodeBlock,
  } from "@reintersect/tiptap-svelte";
  import { Button } from "@reintersect/ui";
  import { FilePreview, filePreviewKind } from "@reintersect/ui/file-preview";
  import { useImageGallery } from "$lib/components/agents/mdx/lightbox/context";

  interface Props {
    view: MessageAttachmentView;
    ondownload: () => void;
    urlsOverride?: FilePreviewUrls;
    variant?: FilePreviewVariant;
    source?: FilePreviewSource;
  }

  const {
    view,
    ondownload,
    urlsOverride,
    variant = "card",
    source = "agent_chat",
  }: Props = $props();

  const gallery = useImageGallery();

  const kind = $derived(filePreviewKind({ fileName: view.fileName, mimeType: view.mimeType }));
  const asset = $derived({ fileUploadId: view.fileUploadId, title: view.fileName });
  const pdf = $derived(kind === "pdf");
  const image = $derived(kind === "image");
  const urls: FilePreviewUrls = $derived(
    urlsOverride ?? {
      inline: image ? attachmentViewerUrl(asset) : attachmentFileUrl(asset),
      thumbnail: pdf || image ? attachmentThumbUrl(asset) : undefined,
      thumbnailSrcSet: pdf || image ? attachmentThumbSrcSet(asset) : undefined,
      pageImage: pdf
        ? (options: DocumentPageImageOptions) => attachmentPageUrl({ ...asset, ...options })
        : undefined,
      content: "api",
    },
  );
</script>

{#snippet codeActions()}
  <Button
    variant="ghost"
    class="text-muted-foreground hover:text-foreground flex h-7 w-7 rounded-none bg-transparent p-0 hover:bg-transparent"
    aria-label={m.common_actions_download_file({ fileName: view.fileName })}
    title={m.common_actions_download_file({ fileName: view.fileName })}
    disabled={!view.downloadable}
    onclick={ondownload}
  >
    <DownloadIcon class="size-4" aria-hidden="true" />
  </Button>
{/snippet}

<FilePreview
  id={view.fileUploadId}
  fileName={view.fileName}
  mimeType={view.mimeType}
  size={view.fileSize}
  pageCount={view.pageCount}
  renderedPageCount={view.renderedPageCount}
  width={view.width}
  height={view.height}
  blurhash={view.blurhash}
  {urls}
  {source}
  available={view.downloadable}
  {gallery}
  {variant}
>
  {#snippet actions()}
    <Button
      variant="ghost"
      size="icon"
      class="text-muted-foreground hover:text-foreground size-8"
      aria-label={m.common_actions_download_file({ fileName: view.fileName })}
      title={m.common_actions_download_file({ fileName: view.fileName })}
      disabled={!view.downloadable}
      onclick={ondownload}
    >
      <DownloadIcon class="size-4" aria-hidden="true" />
    </Button>
  {/snippet}
  {#snippet code(block: CodeFilePreviewBlock)}
    <div class="tiptapEditor">
      <InteractiveCodeBlock
        language={block.language}
        content={block.content}
        file={{ name: block.fileName, size: block.sizeLabel }}
        actions={codeActions}
      />
    </div>
  {/snippet}
</FilePreview>
