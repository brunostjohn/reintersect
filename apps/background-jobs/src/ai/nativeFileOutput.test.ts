import { describe, expect, it } from "@effect/vitest";
import { nativeFileContent, nativeFilesContent } from "./nativeFileOutput";

const png = { mediaType: "image/png", filename: "diagram.png", data: new Uint8Array([1, 2, 3]) };
const pdf = { mediaType: "application/pdf", filename: "report.pdf", data: new Uint8Array([4, 5]) };

describe("nativeFilesContent", () => {
  it("yields only the text part when there are no files", () => {
    expect(nativeFilesContent({ json: { id: "a" }, files: [] })).toEqual({
      type: "content",
      value: [{ type: "text", text: '{"id":"a"}' }],
    });
  });

  it("keeps the order of the files", () => {
    const output = nativeFilesContent({ json: null, files: [pdf, png] });

    expect(output.value.map((part) => ("filename" in part ? part.filename : part.type))).toEqual([
      "text",
      "report.pdf",
      "diagram.png",
    ]);
  });

  it("produces the image and pdf part shapes", () => {
    expect(nativeFilesContent({ json: { ok: true }, files: [png, pdf] })).toEqual({
      type: "content",
      value: [
        { type: "text", text: '{"ok":true}' },
        {
          type: "file",
          mediaType: "image/png",
          filename: "diagram.png",
          data: { type: "data", data: png.data },
        },
        {
          type: "file",
          mediaType: "application/pdf",
          filename: "report.pdf",
          data: { type: "data", data: pdf.data },
        },
      ],
    });
  });

  it("matches nativeFileContent for a single file", () => {
    expect(nativeFileContent({ json: { id: "a" }, ...png })).toStrictEqual(
      nativeFilesContent({ json: { id: "a" }, files: [png] }),
    );
  });
});
