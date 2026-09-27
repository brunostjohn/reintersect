import { describe, expect, it } from "vitest";
import { filePreviewExtension, filePreviewKind, isDelimitedText } from "./filePreviewKind";

describe("filePreviewKind", () => {
  it("prefers the extension over the MIME type", () => {
    expect(filePreviewKind({ fileName: "main.ts", mimeType: "video/mp2t" })).toBe("text");
    expect(filePreviewKind({ fileName: "Report.PDF", mimeType: "application/octet-stream" })).toBe(
      "pdf",
    );
  });

  it("falls back to the MIME type when the extension is unknown", () => {
    expect(filePreviewKind({ fileName: "blob", mimeType: "image/png" })).toBe("image");
    expect(
      filePreviewKind({
        fileName: "x",
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
    ).toBe("spreadsheet");
    expect(filePreviewKind({ fileName: "notes", mimeType: "Text/Plain; charset=utf-8" })).toBe(
      "text",
    );
  });

  it("reads .key as Keynote unless the MIME type is text", () => {
    expect(filePreviewKind({ fileName: "deck.key", mimeType: "" })).toBe("iwork");
    expect(filePreviewKind({ fileName: "server.key", mimeType: "text/plain" })).toBe("text");
  });

  it("classifies delimited text as a spreadsheet", () => {
    const file = { fileName: "rows.csv", mimeType: "text/csv" };

    expect(filePreviewKind(file)).toBe("spreadsheet");
    expect(isDelimitedText(file)).toBe(true);
    expect(isDelimitedText({ fileName: "data", mimeType: "text/tab-separated-values" })).toBe(true);
    expect(isDelimitedText({ fileName: "book.xlsx", mimeType: "" })).toBe(false);
  });

  it("returns other for video", () => {
    expect(filePreviewKind({ fileName: "movie.mp4", mimeType: "video/mp4" })).toBe("other");
    expect(filePreviewKind({ fileName: "clip.webm", mimeType: "application/octet-stream" })).toBe(
      "other",
    );
  });

  it("classifies extensionless and dotfile config as text", () => {
    expect(filePreviewKind({ fileName: "Dockerfile", mimeType: "" })).toBe("text");
    expect(filePreviewKind({ fileName: ".env", mimeType: "" })).toBe("text");
  });

  it("returns other with no name and no MIME type", () => {
    expect(filePreviewKind({ fileName: "", mimeType: "" })).toBe("other");
  });
});

describe("filePreviewExtension", () => {
  it("lowercases the text after the last dot of the basename", () => {
    expect(filePreviewExtension("dir.v2/Archive.TAR.GZ")).toBe("gz");
    expect(filePreviewExtension("README")).toBe("");
    expect(filePreviewExtension("MAKEFILE")).toBe("makefile");
    expect(filePreviewExtension(".env")).toBe("env");
  });
});
