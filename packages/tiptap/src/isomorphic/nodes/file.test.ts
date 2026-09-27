import { generateHTML, generateJSON } from "@tiptap/html/server";
import { StarterKit } from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { File } from "./file";
import { FilePlaceholder } from "./filePlaceholder";
import { ImagePlaceholder } from "./imagePlaceholder";

const extensions = [StarterKit, File, FilePlaceholder, ImagePlaceholder];

describe("file node HTML serialization", () => {
  it.each([
    {
      attrs: { id: "file-1", size: 1024, title: "report.pdf", type: "application/pdf" },
      tag: "file",
      type: "file",
    },
    {
      attrs: { id: "file-1", size: 1024, title: "report.pdf", type: "application/pdf" },
      tag: "file-placeholder",
      type: "filePlaceholder",
    },
    {
      attrs: {
        id: "image-1",
        previewUrl: "blob:preview",
        size: 1024,
        title: "photo.png",
        type: "image/png",
      },
      tag: "image-placeholder",
      type: "imagePlaceholder",
    },
  ])("round-trips the leaf $type node without a content hole", ({ attrs, tag, type }) => {
    const html = generateHTML(
      {
        content: [{ attrs, type }],
        type: "doc",
      },
      extensions,
    );

    expect(html).toContain(`<${tag}`);
    expect(generateJSON(html, extensions).content?.[0]?.attrs?.size).toBe(1024);
  });
});

describe("file node preview attribute", () => {
  const roundTrip = (attrs: Record<string, unknown>) =>
    generateJSON(
      generateHTML({ content: [{ attrs, type: "file" }], type: "doc" }, extensions),
      extensions,
    ).content?.[0]?.attrs;

  it("round-trips a multi-line text preview through data-preview", () => {
    const preview = 'name,note\n"Ada","said ""hi"" & <left>"\n';

    expect(
      roundTrip({ id: "file-1", preview, size: 64, title: "notes.csv", type: "text/csv" }),
    ).toMatchObject({ preview });
  });

  it("keeps an empty preview for an empty file", () => {
    expect(roundTrip({ id: "file-1", preview: "", size: 0, title: "empty.txt" })?.preview).toBe("");
  });

  it("defaults to no preview and renders no data-preview attribute", () => {
    const html = generateHTML(
      {
        content: [{ attrs: { id: "file-1", size: 1024, title: "a.pdf" }, type: "file" }],
        type: "doc",
      },
      extensions,
    );

    expect(html).not.toContain("data-preview");
    expect(generateJSON(html, extensions).content?.[0]?.attrs?.preview).toBeNull();
  });
});
