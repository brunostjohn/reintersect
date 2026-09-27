import type { FileSearchPart } from "./types";
import { describe, expect, it } from "vitest";
import { filePartLabelOf, mimeLabelOf } from "./fileLabel";

describe("mimeLabelOf", () => {
  it.each([
    ["image/png", "PNG image"],
    ["image/svg+xml", "SVG image"],
    ["application/pdf", "PDF document"],
    ["text/plain; charset=utf-8", "Text file"],
    ["text/csv", "CSV file"],
    ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "File"],
    ["", "File"],
  ])("labels %s as %s", (mimeType, label) => {
    expect(mimeLabelOf(mimeType)).toBe(label);
  });
});

describe("filePartLabelOf", () => {
  it.each<[FileSearchPart, string]>([
    [{ kind: "page", number: 3, label: "3" }, "p. 3"],
    [{ kind: "sheet", number: 1, label: "Budget" }, "Sheet Budget"],
    [{ kind: "segment", number: 2, label: "1:05", startMs: 65_000 }, "Moment 1:05"],
  ])("labels %o as %s", (part, label) => {
    expect(filePartLabelOf(part)).toBe(label);
  });
});
