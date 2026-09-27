import { Array, Effect, Option, pipe } from "effect";
import { SHEET_ROWS_MAX, splitCsvRow } from "#assets/delimitedText";
import { makePart, partsText } from "#assets/derivedPart";
import { unreadable } from "#assets/officeError";

const SHEETS_MAX = 50;

const loadSheetJs = (extension: string) =>
  Effect.tryPromise({ try: () => import("xlsx"), catch: unreadable }).pipe(
    Effect.tap((XLSX) =>
      Effect.when(
        Effect.tryPromise({
          try: () => import("xlsx/dist/cpexcel.full.mjs"),
          catch: unreadable,
        }).pipe(Effect.map((codepages) => XLSX.set_cptable(codepages))),
        () => extension === "xls",
      ),
    ),
  );

export const workbookText = Effect.fn("assets.workbookText")(function* (
  bytes: Uint8Array,
  extension: string,
) {
  const XLSX = yield* loadSheetJs(extension);

  return yield* Effect.try({
    try: () => {
      const book = XLSX.read(bytes, {
        type: "array",
        dense: true,
        sheetRows: SHEET_ROWS_MAX,
        cellFormula: false,
        cellHTML: false,
        cellStyles: false,
        bookVBA: false,
      });
      const sheets = pipe(
        book.SheetNames,
        Array.take(SHEETS_MAX),
        Array.filterMap((name) =>
          Option.map(Option.fromNullable(book.Sheets[name]), (sheet) => {
            const csv = XLSX.utils.sheet_to_csv(sheet);
            const header = splitCsvRow(csv.split("\n", 1)[0] ?? "");
            const range = Option.map(
              Option.fromNullable(sheet["!fullref"] ?? sheet["!ref"]),
              XLSX.utils.decode_range,
            );

            return { name, csv, header, range };
          }),
        ),
      );

      return {
        text: partsText(
          Array.map(sheets, ({ csv, name }) => ({ label: name, text: csv })),
          "sheet",
        ),
        parts: Array.map(sheets, ({ csv, header, name, range }, index) =>
          makePart({
            kind: "sheet",
            index,
            label: name,
            text: csv,
            meta: {
              rows: Option.match(range, { onNone: () => 0, onSome: ({ e, s }) => e.r - s.r + 1 }),
              cols: Option.match(range, { onNone: () => 0, onSome: ({ e, s }) => e.c - s.c + 1 }),
              header,
            },
          }),
        ),
      };
    },
    catch: unreadable,
  });
});
