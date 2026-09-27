import type { OdsCellModel, OdsRowModel, OdsSheetModel } from "odf-kit/ods-reader";
import type {
  FilePreviewUrls,
  SheetPreview,
  WorkbookPreview,
} from "#lib/components/ui/file-preview/types.js";
import { Array, Effect, Match, Schema } from "effect";
import {
  FilePreviewDecodeError,
  FilePreviewLibraryLoadError,
  FilePreviewWorkerError,
} from "#lib/components/ui/file-preview/errors.js";
import {
  CLICK_LOAD_MAX_BYTES,
  SHEET_MAX_COLS,
  SHEET_MAX_ROWS,
} from "#lib/components/ui/file-preview/limits.js";
import { loadBytes } from "./byteCache.ts";
import SpreadsheetWorker from "./spreadsheet.worker.ts?worker";
import { WorkbookReply } from "./spreadsheetMessages.ts";

export interface LoadSpreadsheetFileOptions {
  urls: FilePreviewUrls;
  format: "sheetjs" | "ods";
}

export interface LoadDelimitedPreviewOptions {
  key: string;
  text: string;
}

const UTF8_BYTE_ORDER_MARK = [0xef, 0xbb, 0xbf];

const WORKBOOK_CACHE_LIMIT = 8;

const workbooks = new Map<string, WorkbookPreview>();

const rememberWorkbook = (key: string, workbook: WorkbookPreview) => {
  workbooks.delete(key);
  workbooks.set(key, workbook);

  for (const oldest of workbooks.keys()) {
    if (workbooks.size <= WORKBOOK_CACHE_LIMIT) return;
    workbooks.delete(oldest);
  }
};

export const peekWorkbook = (key: string) => workbooks.get(key);

const workerReply = (worker: Worker, bytes: Uint8Array) =>
  Effect.async<unknown, FilePreviewWorkerError>((resume) => {
    const copy = bytes.slice();
    worker.onmessage = (event) => resume(Effect.succeed(event.data));
    worker.onerror = () => resume(Effect.fail(new FilePreviewWorkerError()));
    worker.onmessageerror = () => resume(Effect.fail(new FilePreviewWorkerError()));
    worker.postMessage({ bytes: copy }, [copy.buffer]);
  });

const parseInWorker = (bytes: Uint8Array) =>
  Effect.acquireUseRelease(
    Effect.sync(() => new SpreadsheetWorker()),
    (worker) => workerReply(worker, bytes),
    (worker) => Effect.sync(() => worker.terminate()),
  ).pipe(
    Effect.flatMap(Schema.decodeUnknown(WorkbookReply)),
    Effect.catchTag("ParseError", () => Effect.fail(new FilePreviewWorkerError())),
    Effect.flatMap((reply) =>
      Match.value(reply).pipe(
        Match.when({ error: "decode" }, () => Effect.fail(new FilePreviewDecodeError())),
        Match.orElse(({ sheets }) => Effect.succeed<WorkbookPreview>({ sheets })),
      ),
    ),
  );

const isFilled = (cell: OdsCellModel) => cell.type !== "empty" && cell.type !== "covered";

const cellText = (cell: OdsCellModel) => cell.displayText ?? `${cell.value ?? ""}`;

const rowText = (row: OdsRowModel | undefined, columnCount: number) => {
  const cells = new Map(row?.cells.map((cell) => [cell.colIndex, cellText(cell)]));

  return Array.makeBy(columnCount, (column) => cells.get(column) ?? "");
};

const odsSheet = (sheet: OdsSheetModel): SheetPreview => {
  const rows = sheet.rows.filter((row) => row.index < SHEET_MAX_ROWS);
  const filled = rows.flatMap((row) => row.cells.filter(isFilled));
  const rowCount = Array.reduce(rows, 0, (count, row) => Math.max(count, row.index + 1));
  const widest = Array.reduce(filled, 1, (count, cell) => Math.max(count, cell.colIndex + 1));
  const columnCount = Math.min(SHEET_MAX_COLS, widest);
  const byIndex = new Map(rows.map((row) => [row.index, row]));

  return {
    name: sheet.name,
    rows:
      rowCount === 0
        ? []
        : Array.makeBy(rowCount, (index) => rowText(byIndex.get(index), columnCount)),
    truncated:
      rows.length < sheet.rows.length || filled.some((cell) => cell.colIndex >= SHEET_MAX_COLS),
  };
};

const parseOds = (bytes: Uint8Array) =>
  Effect.tryPromise({
    try: () => import("odf-kit/ods-reader"),
    catch: () => new FilePreviewLibraryLoadError({ library: "odf-kit" }),
  }).pipe(
    Effect.flatMap(({ readOds }) =>
      Effect.try({ try: () => readOds(bytes), catch: () => new FilePreviewDecodeError() }),
    ),
    Effect.map((document): WorkbookPreview => ({ sheets: document.sheets.map(odsSheet) })),
  );

export const loadSpreadsheet = (bytes: Uint8Array, format: "sheetjs" | "ods") =>
  Match.value(format).pipe(
    Match.when("sheetjs", () => parseInWorker(bytes)),
    Match.when("ods", () => parseOds(bytes)),
    Match.exhaustive,
  );

export const loadSpreadsheetFile = ({ urls, format }: LoadSpreadsheetFileOptions) =>
  loadBytes(urls, { maxBytes: CLICK_LOAD_MAX_BYTES }).pipe(
    Effect.flatMap(({ bytes }) => loadSpreadsheet(bytes, format)),
    Effect.tap((workbook) => Effect.sync(() => rememberWorkbook(urls.inline, workbook))),
  );

export const loadDelimitedPreview = ({ key, text }: LoadDelimitedPreviewOptions) =>
  Effect.suspend(() => Effect.fromNullable(peekWorkbook(key))).pipe(
    Effect.orElse(() =>
      parseInWorker(
        new Uint8Array([...UTF8_BYTE_ORDER_MARK, ...new TextEncoder().encode(text)]),
      ).pipe(Effect.tap((workbook) => Effect.sync(() => rememberWorkbook(key, workbook)))),
    ),
    Effect.withSpan("filePreview.parseDelimitedPreview"),
  );
