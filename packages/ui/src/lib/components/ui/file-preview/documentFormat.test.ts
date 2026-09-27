import { describe, expect, it } from "vitest";
import { documentFormat, presentationFormat, spreadsheetFormat } from "./documentFormat.ts";

const WORD_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const SLIDES_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

describe("documentFormat", () => {
  it.each([
    ["report.docx", "", "docx"],
    ["template.dotx", "", "docx"],
    ["report", WORD_MIME, "docx"],
    ["notes.odt", "", "odt"],
    ["notes", "application/vnd.oasis.opendocument.text", "odt"],
    ["legacy.doc", "application/msword", "unsupported"],
    ["legacy.rtf", "application/rtf", "unsupported"],
    ["legacy.doc", WORD_MIME, "unsupported"],
    ["legacy", "application/msword", "unsupported"],
  ])("maps %s (%s) to %s", (fileName, mimeType, format) => {
    expect(documentFormat({ fileName, mimeType })).toBe(format);
  });
});

describe("spreadsheetFormat", () => {
  it.each([
    ["budget.ods", "", "ods"],
    ["budget", "application/vnd.oasis.opendocument.spreadsheet", "ods"],
    ["budget.xlsx", "", "sheetjs"],
    ["budget.csv", "text/csv", "sheetjs"],
    ["budget.xls", "application/vnd.ms-excel", "sheetjs"],
  ])("maps %s (%s) to %s", (fileName, mimeType, format) => {
    expect(spreadsheetFormat({ fileName, mimeType })).toBe(format);
  });
});

describe("presentationFormat", () => {
  it.each([
    ["deck.pptx", "", "pptx"],
    ["deck.potx", "", "pptx"],
    ["deck.ppsx", "", "pptx"],
    ["deck", SLIDES_MIME, "pptx"],
    ["deck.ppt", "application/vnd.ms-powerpoint", "unsupported"],
    ["deck.odp", "application/vnd.oasis.opendocument.presentation", "unsupported"],
    ["deck", "application/octet-stream", "unsupported"],
  ])("maps %s (%s) to %s", (fileName, mimeType, format) => {
    expect(presentationFormat({ fileName, mimeType })).toBe(format);
  });
});
