<script lang="ts">
  import type jspreadsheet from "jspreadsheet-ce";
  import type { Attachment } from "svelte/attachments";
  import type {
    FilePreviewFailureReason,
    SheetPreview,
    WorkbookPreview,
  } from "#lib/components/ui/file-preview/types.js";
  import { m } from "@reintersect/copy/messages";
  import { Array, Effect } from "effect";
  import {
    FilePreviewLibraryLoadError,
    FilePreviewRenderError,
  } from "#lib/components/ui/file-preview/errors.js";
  import { SHEET_MAX_COLS, SHEET_MAX_ROWS } from "#lib/components/ui/file-preview/limits.js";

  interface Props {
    workbook: WorkbookPreview;
    onfailure: (reason: FilePreviewFailureReason) => void;
  }

  const { workbook, onfailure }: Props = $props();

  const TAB_BAR_HEIGHT = 40;
  const truncated = $derived(workbook.sheets.some((sheet) => sheet.truncated));

  const loadLibrary = Effect.tryPromise({
    try: () =>
      Promise.all([import("jspreadsheet-ce"), import("jspreadsheet-ce/dist/jspreadsheet.css")]),
    catch: () => new FilePreviewLibraryLoadError({ library: "jspreadsheet-ce" }),
  }).pipe(Effect.map(([library]) => library.default));

  const worksheet = (sheet: SheetPreview, height: number): jspreadsheet.WorksheetOptions => ({
    worksheetName: sheet.name,
    data: sheet.rows.map((row) => [...row]),
    minDimensions: [
      Math.max(
        1,
        Array.reduce(sheet.rows, 0, (widest, row) => Math.max(widest, row.length)),
      ),
      Math.max(1, sheet.rows.length),
    ],
    editable: false,
    allowComments: false,
    allowInsertRow: false,
    allowInsertColumn: false,
    allowDeleteRow: false,
    allowDeleteColumn: false,
    allowRenameColumn: false,
    columnDrag: false,
    rowDrag: false,
    columnSorting: false,
    lazyLoading: true,
    tableOverflow: true,
    tableHeight: `${height}px`,
    tableWidth: "100%",
  });

  const stopContextMenu = (event: Event) => event.stopPropagation();

  const isMounted = (
    element: HTMLDivElement,
  ): element is jspreadsheet.JspreadsheetInstanceElement => "spreadsheet" in element;

  const grid: Attachment<HTMLDivElement> = (element) => {
    const { sheets } = workbook;

    const mount = (library: typeof jspreadsheet) =>
      Effect.try({
        try: () => {
          library(element, {
            tabs: false,
            toolbar: false,
            about: false,
            allowExport: false,
            parseFormulas: false,
            parseHTML: false,
            worksheets: sheets.map((sheet) =>
              worksheet(sheet, Math.max(160, element.clientHeight - TAB_BAR_HEIGHT)),
            ),
          });
          element.addEventListener("contextmenu", stopContextMenu);
          return library;
        },
        catch: () => new FilePreviewRenderError(),
      });

    const unmount = (library: typeof jspreadsheet) =>
      Effect.sync(() => {
        element.removeEventListener("contextmenu", stopContextMenu);
        if (isMounted(element)) library.destroy(element, true);
      });

    return Effect.runCallback(
      loadLibrary.pipe(
        Effect.flatMap((library) => Effect.acquireRelease(mount(library), unmount)),
        Effect.andThen(Effect.never),
        Effect.scoped,
        Effect.catchTags({
          FilePreviewLibraryLoadError: () => Effect.sync(() => onfailure("library_load")),
          FilePreviewRenderError: () => Effect.sync(() => onfailure("render")),
        }),
      ),
    );
  };
</script>

<div class="flex h-full min-h-0 flex-col">
  {#if truncated}
    <p class="shrink-0 border-b bg-muted/50 px-4 py-2 text-xs text-muted-foreground" role="status">
      {m.ui_file_preview_sheet_truncated({
        rows: SHEET_MAX_ROWS.toLocaleString("en-US"),
        columns: SHEET_MAX_COLS,
      })}
    </p>
  {/if}

  <div class="file-preview-sheet min-h-0 flex-1" {@attach grid}></div>
</div>

<style>
  .file-preview-sheet :global {
    .jtabs {
      display: flex;
      flex-direction: column;
      height: 100%;
      max-width: none;
    }

    .jtabs-headers-container {
      display: flex;
      flex-shrink: 0;
      align-items: stretch;
      height: 40px;
      overflow-x: auto;
      border-bottom: 1px solid hsl(var(--border));
      padding-inline: 0.5rem;
    }

    .jtabs-headers {
      display: flex;
      align-items: stretch;
    }

    .jtabs-headers > div:not(.jtabs-border) {
      display: flex;
      align-items: center;
      padding-inline: 0.75rem;
      border-bottom: 2px solid transparent;
      color: hsl(var(--muted-foreground));
      font-size: 0.8125rem;
      white-space: nowrap;
      cursor: pointer;
    }

    .jtabs-headers > div.jtabs-selected {
      border-bottom-color: hsl(var(--foreground));
      color: hsl(var(--foreground));
      font-weight: 500;
    }

    .jtabs-border,
    .jtabs-controls {
      display: none;
    }

    .jtabs-content {
      flex: 1;
      min-height: 0;
    }

    .jtabs-content > div {
      display: none;
    }

    .jtabs-content > div.jtabs-selected {
      display: block;
    }

    .jss_content {
      /* biome-ignore lint/complexity/noImportantStyles: jspreadsheet sets this shadow inline */
      box-shadow: none !important;
    }

    .jss_worksheet {
      background-color: hsl(var(--background));
      color: hsl(var(--foreground));
      font-size: 0.75rem;
      border-right-color: hsl(var(--border));
      border-bottom-color: hsl(var(--border));
    }

    .jss_worksheet > thead > tr > td,
    .jss_worksheet > tbody > tr > td {
      border-top-color: hsl(var(--border));
      border-left-color: hsl(var(--border));
    }

    .jss_worksheet > thead > tr > td,
    .jss_worksheet > tbody > tr > td:first-child {
      background-color: hsl(var(--muted));
      color: hsl(var(--muted-foreground));
    }
  }
</style>
