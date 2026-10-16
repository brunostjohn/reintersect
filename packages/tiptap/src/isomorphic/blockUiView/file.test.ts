import { describe, expect, it } from "vitest";
import { fileTypeTag } from "./file.ts";

describe("fileTypeTag", () => {
  it("prefers the MIME type", () => {
    expect(fileTypeTag({ name: "report", mimeType: "application/pdf" })).toBe("PDF");
    expect(fileTypeTag({ name: "notes.txt", mimeType: "image/png" })).toBe("PNG");
  });

  it("falls back to a known extension", () => {
    expect(fileTypeTag({ name: "Q3 Plan.DOCX" })).toBe("DOCX");
    expect(fileTypeTag({ name: "clip.mov", mimeType: "application/octet-stream" })).toBe("MOV");
  });

  it("shows no tag for anything unknown", () => {
    expect(fileTypeTag({ name: "archive.tar.gz" })).toBeUndefined();
    expect(fileTypeTag({ name: "Makefile" })).toBeUndefined();
  });
});
