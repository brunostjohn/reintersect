import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { TEXT_MAX_BYTES } from "#lib/components/ui/file-preview/limits.js";
import { textPreviewFormat } from "./sniff.ts";

describe("textPreviewFormat", () => {
  it.each([
    { fileName: "main.ts", mimeType: "application/typescript", format: "text" },
    { fileName: "settings.cfg", mimeType: "", format: "text" },
    { fileName: "settings.cfg", mimeType: "application/octet-stream", format: "text" },
    { fileName: "people.csv", mimeType: "text/csv", format: "delimited" },
    { fileName: "people.tsv", mimeType: "", format: "delimited" },
  ])("captures $fileName as $format", ({ fileName, mimeType, format }) => {
    expect(textPreviewFormat({ fileName, mimeType, size: 100 })).toEqual(Option.some(format));
  });

  it.each([
    { fileName: "budget.xlsx", mimeType: "" },
    { fileName: "report.pdf", mimeType: "application/pdf" },
    { fileName: "archive.zip", mimeType: "application/zip" },
  ])("skips $fileName", ({ fileName, mimeType }) => {
    expect(Option.isNone(textPreviewFormat({ fileName, mimeType, size: 100 }))).toBe(true);
  });

  it("skips text files above the text preview limit", () => {
    const file = { fileName: "main.ts", mimeType: "", size: TEXT_MAX_BYTES + 1 };

    expect(Option.isNone(textPreviewFormat(file))).toBe(true);
  });
});
