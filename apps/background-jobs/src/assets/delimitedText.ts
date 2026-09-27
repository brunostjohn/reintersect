import { Array, Option } from "effect";
import { makePart } from "#assets/derivedPart";
import { EXTRACTED_TEXT_MAX_BYTES, utf8Prefix } from "#assets/textCap";

export const SHEET_ROWS_MAX = 1000;

const NEWLINE = 10;

const CSV_CELL = /(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/gu;

export interface DelimitedTextOptions {
  readonly bytes: Uint8Array;
  readonly label: string;
  readonly tabSeparated: boolean;
}

export const splitCsvRow = (row: string) =>
  Array.map(Array.fromIterable(row.matchAll(CSV_CELL)), ([, quoted, bare = ""]) =>
    quoted === undefined ? bare : quoted.replaceAll('""', '"'),
  );

const splitRow = (row: string, tabSeparated: boolean) =>
  tabSeparated ? row.split("\t") : splitCsvRow(row);

const countRows = (bytes: Uint8Array) => {
  const newlines = bytes.reduce((count, byte) => (byte === NEWLINE ? count + 1 : count), 0);
  const unterminated = bytes.length > 0 && bytes.at(-1) !== NEWLINE ? 1 : 0;

  return newlines + unterminated;
};

export const delimitedText = ({ bytes, label, tabSeparated }: DelimitedTextOptions) => {
  const text = utf8Prefix(bytes, EXTRACTED_TEXT_MAX_BYTES);
  const rows = text.split(/\r?\n/u);
  const header = splitRow(
    Option.getOrElse(Array.head(rows), () => ""),
    tabSeparated,
  );

  return {
    text,
    parts:
      text.trim().length === 0
        ? []
        : [
            makePart({
              kind: "sheet",
              index: 0,
              label,
              text: Array.take(rows, SHEET_ROWS_MAX).join("\n"),
              meta: { rows: countRows(bytes), cols: header.length, header },
            }),
          ],
  };
};
