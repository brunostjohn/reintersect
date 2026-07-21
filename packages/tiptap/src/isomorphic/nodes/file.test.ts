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
