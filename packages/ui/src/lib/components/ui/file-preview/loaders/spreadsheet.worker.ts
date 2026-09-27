import { Array, Option, Schema } from "effect";
import * as XLSX from "xlsx";
import { SHEET_MAX_COLS, SHEET_MAX_ROWS } from "#lib/components/ui/file-preview/limits.js";
import { SpreadsheetRequest, type WorkbookReply } from "./spreadsheetMessages.ts";

const cappedRange = (reference: string) => {
  const range = XLSX.utils.decode_range(reference);
  const lastColumn = Math.min(range.e.c, range.s.c + SHEET_MAX_COLS - 1);

  return {
    range: XLSX.utils.encode_range({ s: range.s, e: { r: range.e.r, c: lastColumn } }),
    columnsCut: range.e.c > lastColumn,
  };
};

const sheetRows = (sheet: XLSX.WorkSheet) =>
  Option.fromNullable(sheet["!ref"]).pipe(
    Option.map(cappedRange),
    Option.map(({ range, columnsCut }) => ({
      rows: XLSX.utils.sheet_to_json<string[]>(sheet, {
        header: 1,
        raw: false,
        defval: "",
        range,
      }),
      columnsCut,
    })),
    Option.getOrElse(() => ({ rows: Array.empty<string[]>(), columnsCut: false })),
  );

const sheetPreview = (name: string, sheet: XLSX.WorkSheet) => {
  const { rows, columnsCut } = sheetRows(sheet);

  return {
    name,
    rows: rows.slice(0, SHEET_MAX_ROWS).map((row) => row.map((cell) => `${cell}`)),
    truncated: columnsCut || rows.length > SHEET_MAX_ROWS,
  };
};

const parseWorkbook = (bytes: Uint8Array): typeof WorkbookReply.Encoded => {
  try {
    const workbook = XLSX.read(bytes, {
      type: "array",
      dense: true,
      sheetRows: SHEET_MAX_ROWS + 1,
      cellDates: true,
      cellFormula: false,
      cellHTML: false,
      cellStyles: false,
      bookVBA: false,
    });

    return {
      sheets: Array.filterMap(workbook.SheetNames, (name) =>
        Option.fromNullable(workbook.Sheets[name]).pipe(
          Option.map((sheet) => sheetPreview(name, sheet)),
        ),
      ),
    };
  } catch {
    return { error: "decode" };
  }
};

globalThis.addEventListener("message", (event: MessageEvent<unknown>) => {
  const reply = Schema.decodeUnknownOption(SpreadsheetRequest)(event.data).pipe(
    Option.match({
      onNone: (): typeof WorkbookReply.Encoded => ({ error: "decode" }),
      onSome: ({ bytes }) => parseWorkbook(bytes),
    }),
  );

  globalThis.postMessage(reply);
});
