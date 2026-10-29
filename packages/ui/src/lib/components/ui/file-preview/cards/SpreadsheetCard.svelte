<script lang="ts">
  import type { Snippet } from "svelte";
  import type {
    FilePreviewFailureReason,
    FilePreviewFile,
    FilePreviewSource,
    FilePreviewVariant,
    WorkbookPreview,
  } from "#lib/components/ui/file-preview/types.js";
  import { m } from "@reintersect/copy/messages";
  import { filePreviewExtension, isDelimitedText } from "@reintersect/effect/types/filePreviewKind";
  import { Effect, Exit } from "effect";
  import { untrack } from "svelte";
  import {
    getFilePreviewAnalytics,
    reportFilePreviewOutcome,
  } from "#lib/components/ui/file-preview/analytics.js";
  import { spreadsheetFormat } from "#lib/components/ui/file-preview/documentFormat.js";
  import { AUTO_LOAD_MAX_BYTES } from "#lib/components/ui/file-preview/limits.js";
  import {
    loadDelimitedPreview,
    loadSpreadsheetFile,
    peekWorkbook,
  } from "#lib/components/ui/file-preview/loaders/spreadsheet.js";
  import { PreviewLoader } from "#lib/components/ui/file-preview/previewLoader.svelte.js";
  import DocumentDialog from "#lib/components/ui/file-preview/viewers/DocumentDialog.svelte";
  import SheetSnapshot from "#lib/components/ui/file-preview/viewers/SheetSnapshot.svelte";
  import SpreadsheetGrid from "#lib/components/ui/file-preview/viewers/SpreadsheetGrid.svelte";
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

  const analytics = getFilePreviewAnalytics();

  const previewKey = untrack(() => `spreadsheet-preview:${file.urls.inline}`);
  const delimitedPreview = $derived(isDelimitedText(file) ? file.textPreview : undefined);
  let previewWorkbook = $state.raw(untrack(() => peekWorkbook(previewKey)));

  const loader = new PreviewLoader<WorkbookPreview>({
    key: untrack(() => `spreadsheet:${file.urls.inline}`),
    kind: "spreadsheet",
    size: () => file.size,
    maxAutoBytes: AUTO_LOAD_MAX_BYTES,
    live: () => live,
    source: untrack(() => source),
    peek: () =>
      peekWorkbook(file.urls.inline) ??
      (delimitedPreview?.complete ? peekWorkbook(previewKey) : undefined),
    load: () =>
      delimitedPreview?.complete
        ? loadDelimitedPreview({ key: previewKey, text: delimitedPreview.text })
        : loadSpreadsheetFile({ urls: file.urls, format: spreadsheetFormat(file) }),
    openedOnView: () => delimitedPreview !== undefined,
  });

  $effect(() => {
    const text = delimitedPreview?.text;
    if (text === undefined) return;

    return untrack(() =>
      Effect.runCallback(loadDelimitedPreview({ key: previewKey, text }), {
        onExit: (exit) => {
          if (Exit.isSuccess(exit)) previewWorkbook = exit.value;
        },
      }),
    );
  });

  let open = $state(false);
  let gridFailed = $state(false);
  const workbook = $derived.by(() => {
    if (loader.state.status === "ready") return loader.state.value;
    if (delimitedPreview?.complete) return previewWorkbook;
  });
  const shownWorkbook = $derived(workbook ?? previewWorkbook);
  const firstSheet = $derived(shownWorkbook?.sheets[0]);
  const sheetCount = $derived(shownWorkbook?.sheets.length);
  const cardState = $derived.by(() => {
    const { status } = loader.state;
    if (!previewWorkbook) return status;
    if (status === "idle" || status === "loading") return "ready" as const;

    return status;
  });
  const extension = $derived(filePreviewExtension(file.fileName).toUpperCase() || "Spreadsheet");
  const kindLabel = $derived.by(() => {
    if (sheetCount === undefined) return extension;

    return `${extension} · ${sheetCount === 1 ? "1 sheet" : `${sheetCount} sheets`}`;
  });

  const openDialog = () => {
    open = true;
    reportFilePreviewOutcome(analytics, {
      event: "file_preview_opened",
      properties: { kind: "spreadsheet", source, trigger: "click" },
    });
  };

  const failGrid = (reason: FilePreviewFailureReason) => {
    gridFailed = true;
    reportFilePreviewOutcome(analytics, {
      event: "file_preview_failed",
      properties: { kind: "spreadsheet", source, reason },
    });
  };
</script>

{#snippet snapshot()}
  {#if firstSheet && variant === "preview"}
    <div class="bg-background overflow-hidden">
      <div class="w-[200%] origin-top-left scale-50"><SheetSnapshot sheet={firstSheet} /></div>
    </div>
  {:else if firstSheet && variant === "tile"}
    <div class="bg-background overflow-hidden">
      <div class="w-[400%] origin-top-left scale-[0.25]"><SheetSnapshot sheet={firstSheet} /></div>
    </div>
  {:else if firstSheet}
    <SheetSnapshot sheet={firstSheet} />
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
  sizing={firstSheet?.rows.length ? "content" : "fill"}
  class={className}
  {variant}
/>

{#if workbook}
  <DocumentDialog
    {open}
    fileName={file.fileName}
    openUrl={file.urls.inline}
    {actions}
    onclose={() => (open = false)}
  >
    {#if gridFailed}
      <p class="text-muted-foreground grid h-full place-items-center p-6 text-sm">
        {m.ui_file_preview_spreadsheet_unavailable()}
      </p>
    {:else if open}
      <SpreadsheetGrid {workbook} onfailure={failGrid} />
    {/if}
  </DocumentDialog>
{/if}
