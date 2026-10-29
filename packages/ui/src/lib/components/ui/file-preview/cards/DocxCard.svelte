<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type {
    FilePreviewFailureReason,
    FilePreviewFile,
    FilePreviewSource,
    FilePreviewVariant,
  } from "#lib/components/ui/file-preview/types.js";
  import { m } from "@reintersect/copy/messages";
  import { filePreviewExtension } from "@reintersect/effect/types/filePreviewKind";
  import { Effect, Option } from "effect";
  import { untrack } from "svelte";
  import {
    getFilePreviewAnalytics,
    reportFilePreviewOutcome,
  } from "#lib/components/ui/file-preview/analytics.js";
  import { documentFormat } from "#lib/components/ui/file-preview/documentFormat.js";
  import { FilePreviewDecodeError } from "#lib/components/ui/file-preview/errors.js";
  import { AUTO_LOAD_MAX_BYTES } from "#lib/components/ui/file-preview/limits.js";
  import { getCachedBytes, loadBytes } from "#lib/components/ui/file-preview/loaders/byteCache.js";
  import { PreviewLoader } from "#lib/components/ui/file-preview/previewLoader.svelte.js";
  import DocumentDialog from "#lib/components/ui/file-preview/viewers/DocumentDialog.svelte";
  import DocxDocument from "#lib/components/ui/file-preview/viewers/DocxDocument.svelte";
  import OdtDocument from "#lib/components/ui/file-preview/viewers/OdtDocument.svelte";
  import { inViewport } from "#lib/components/ui/file-preview/viewport.js";
  import { cn } from "#lib/utils.js";
  import DocumentCard from "./DocumentCard.svelte";

  interface Props {
    file: FilePreviewFile;
    source: FilePreviewSource;
    live: boolean;
    actions?: Snippet;
    class?: string;
    variant?: FilePreviewVariant;
  }

  const { file, source, live, actions, class: className, variant }: Props = $props();

  const ODT_PAGE_WIDTH = 816;
  const KIND_LABELS = new Set(["docx", "dotx", "odt"]);

  const analytics = getFilePreviewAnalytics();

  const format = $derived(documentFormat(file));

  const loader = new PreviewLoader<Uint8Array>({
    key: untrack(() => `document:${file.urls.inline}`),
    kind: "document",
    size: () => file.size,
    maxAutoBytes: AUTO_LOAD_MAX_BYTES,
    live: () => live,
    source: untrack(() => source),
    peek: () =>
      getCachedBytes(file.urls.inline).pipe(
        Option.map(({ bytes }) => bytes),
        Option.getOrUndefined,
      ),
    load: () =>
      format === "unsupported"
        ? Effect.fail(new FilePreviewDecodeError())
        : loadBytes(file.urls, { maxBytes: AUTO_LOAD_MAX_BYTES }).pipe(
            Effect.map(({ bytes }) => bytes),
          ),
  });

  let open = $state(false);
  let snapshotFailed = $state(false);
  let documentFailed = $state(false);
  let seen = $state(false);
  let boxWidth = $state(0);
  let docxPageWidth = $state(0);
  const documentBytes = $derived(loader.state.status === "ready" ? loader.state.value : undefined);
  const pageWidth = $derived(format === "odt" ? ODT_PAGE_WIDTH : docxPageWidth);
  const scale = $derived(pageWidth > 0 ? boxWidth / pageWidth : 0);
  const cardState = $derived(snapshotFailed ? "failed" : loader.state.status);

  const kindLabel = $derived.by(() => {
    const extension = filePreviewExtension(file.fileName);
    if (KIND_LABELS.has(extension)) return extension.toUpperCase();
    if (format === "odt") return "ODT";

    return "DOCX";
  });

  const reportFailure = (reason: FilePreviewFailureReason) =>
    reportFilePreviewOutcome(analytics, {
      event: "file_preview_failed",
      properties: { kind: "document", source, reason },
    });

  const failSnapshot = (reason: FilePreviewFailureReason) => {
    snapshotFailed = true;
    reportFailure(reason);
  };

  const failDocument = (reason: FilePreviewFailureReason) => {
    documentFailed = true;
    reportFailure(reason);
  };

  const openDialog = () => {
    open = true;
    reportFilePreviewOutcome(analytics, {
      event: "file_preview_opened",
      properties: { kind: "document", source, trigger: "click" },
    });
  };

  const snapshotViewport = inViewport((visible) => {
    if (visible) seen = true;
  });

  const observeWidth =
    (onwidth: (width: number) => void): Attachment<HTMLElement> =>
    (element) => {
      const observer = new ResizeObserver(([entry]) => onwidth(entry?.contentRect.width ?? 0));
      observer.observe(element);
      return () => observer.disconnect();
    };

  const measureBox = observeWidth((width) => {
    boxWidth = width;
  });

  const measureDocxPage = observeWidth((width) => {
    docxPageWidth = width;
  });
</script>

{#snippet snapshot()}
  {#if documentBytes && !snapshotFailed}
    <div
      class={cn("size-full overflow-hidden text-left", scale > 0 && "bg-white")}
      {@attach measureBox}
      {@attach snapshotViewport}
    >
      {#if seen && boxWidth > 0}
        <div
          class={cn("pointer-events-none origin-top-left", scale === 0 && "invisible")}
          style:width={format === "odt" ? `${ODT_PAGE_WIDTH}px` : undefined}
          style:--doc-scale={scale}
          style:transform="scale(var(--doc-scale))"
          inert
        >
          {#if format === "odt"}
            <OdtDocument bytes={documentBytes} onfailure={failSnapshot} variant="page" />
          {:else}
            <div class="w-max" {@attach measureDocxPage}>
              <DocxDocument bytes={documentBytes} onfailure={failSnapshot} variant="page" />
            </div>
          {/if}
        </div>
      {/if}
    </div>
  {/if}
{/snippet}

<DocumentCard
  fileName={file.fileName}
  {kindLabel}
  size={file.size}
  state={cardState}
  interactive={live}
  {snapshot}
  {actions}
  onopen={openDialog}
  onpreview={() => loader.request("click")}
  attachment={loader.viewport}
  blurhash={file.blurhash}
  mimeType={file.mimeType}
  class={className}
  {variant}
/>

{#if documentBytes}
  <DocumentDialog
    {open}
    fileName={file.fileName}
    openUrl={file.urls.inline}
    {actions}
    onclose={() => (open = false)}
  >
    {#if documentFailed}
      <p class="text-muted-foreground grid h-full place-items-center p-6 text-sm">
        {m.ui_file_preview_document_unavailable()}
      </p>
    {:else if open && format === "odt"}
      <OdtDocument bytes={documentBytes} onfailure={failDocument} />
    {:else if open}
      <DocxDocument bytes={documentBytes} onfailure={failDocument} />
    {/if}
  </DocumentDialog>
{/if}
