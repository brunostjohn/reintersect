import { OdsDocument } from "odf-kit/ods";
import { OdtDocument } from "odf-kit/odt";
import * as XLSX from "xlsx";
import { normalizeZip } from "./zip.ts";

const CREATION_DATE = new Date(0);

export const BUDGET_ROWS: ReadonlyArray<ReadonlyArray<string | number>> = [
  ["Category", "Q1", "Q2", "Q3"],
  ["Design", 12_500, 13_200, 14_100],
  ["Engineering", 48_200, 50_100, 52_750],
  ["Marketing", 9800, 11_250, 10_400],
  ["Operations", 7300, 7450, 7600],
  ["Research", 5600, 6100, 6900],
];

const NOTES_ROWS: ReadonlyArray<ReadonlyArray<string>> = [
  ["Topic", "Note"],
  ["Hiring", "Two engineers join in Q2"],
  ["Tooling", "Renew design licences in Q3"],
];

const mutableRows = <T>(rows: ReadonlyArray<ReadonlyArray<T>>) => rows.map((row) => [...row]);

export const buildXlsx = () => {
  const workbook = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet(mutableRows(BUDGET_ROWS)),
    "Budget",
  );
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(mutableRows(NOTES_ROWS)), "Notes");

  const bytes: Buffer = XLSX.write(workbook, {
    type: "buffer",
    bookType: "xlsx",
    compression: true,
    Props: { CreatedDate: CREATION_DATE },
  });

  return normalizeZip(new Uint8Array(bytes));
};

export const buildCsv = () =>
  new TextEncoder().encode(`${BUDGET_ROWS.map((row) => row.join(",")).join("\n")}\n`);

export const buildOds = async () => {
  const document = new OdsDocument().setMetadata({
    title: "Reintersect sample spreadsheet",
    creationDate: CREATION_DATE,
  });
  const budget = document.addSheet("Budget");
  const notes = document.addSheet("Notes");

  for (const row of BUDGET_ROWS) budget.addRow([...row]);
  for (const row of NOTES_ROWS) notes.addRow([...row]);

  return normalizeZip(await document.save());
};

export const buildOdt = async () => {
  const document = new OdtDocument()
    .setMetadata({ title: "Reintersect sample document", creationDate: CREATION_DATE })
    .addHeading("Reintersect sample document", 1)
    .addParagraph("This document exercises the OpenDocument text preview.")
    .addList(["Headings render in the outline", "Paragraphs keep their order"])
    .addParagraph("The last paragraph closes the fixture.");

  return normalizeZip(await document.save());
};
