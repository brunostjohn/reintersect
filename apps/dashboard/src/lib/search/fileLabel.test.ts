import { describe, expect, it } from "vitest";
import { mimeLabelOf } from "./fileLabel";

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
