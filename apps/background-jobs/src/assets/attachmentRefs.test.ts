import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { attachmentRefs } from "#assets/attachmentRefs";

const paragraph = (...content: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "paragraph",
  content: [...content],
});

describe("attachmentRefs", () => {
  it("collects image and file ids in document order without duplicates", () => {
    const content: JSONContent = {
      type: "doc",
      content: [
        paragraph({ type: "text", text: "See attached" }),
        { type: "image", attrs: { id: "img_1", src: "https://example.test/a.png" } },
        paragraph({ type: "file", attrs: { id: "file_1", title: "plan.pdf" } }),
        { type: "image", attrs: { id: "img_1" } },
        { type: "file", attrs: { id: "file_2" } },
      ],
    };

    expect(attachmentRefs(content)).toStrictEqual([
      { id: "img_1", kind: "image" },
      { id: "file_1", kind: "file" },
      { id: "file_2", kind: "file" },
    ]);
  });

  it("collects video attachments as videos", () => {
    const content: JSONContent = {
      type: "doc",
      content: [
        { type: "video", attrs: { id: "video_1", title: "demo.mp4" } },
        { type: "file", attrs: { id: "file_1" } },
      ],
    };

    expect(attachmentRefs(content)).toStrictEqual([
      { id: "video_1", kind: "video" },
      { id: "file_1", kind: "file" },
    ]);
  });

  it("skips attachment nodes without an id", () => {
    const content: JSONContent = {
      type: "doc",
      content: [
        { type: "image", attrs: { id: null, src: "blob:local" } },
        { type: "file", attrs: { id: "" } },
        { type: "file" },
        { type: "mention", attrs: { id: "person_1" } },
      ],
    };

    expect(attachmentRefs(content)).toStrictEqual([]);
  });
});
