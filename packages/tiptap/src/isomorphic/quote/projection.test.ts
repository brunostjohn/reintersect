import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { projectDocumentSegments, projectPreviewSegments } from "#isomorphic/projection.ts";
import { quoteNode } from "./attrs";

const mention = {
  type: "mention",
  attrs: { id: "member-1", text: "Ada", itemType: "person", emoji: null, contextLabel: null },
};

const document: JSONContent = {
  type: "doc",
  content: [
    quoteNode({
      source: { kind: "post", id: "post-1" },
      anchor: { exact: "Ship it", prefix: "", suffix: "", start: 0 },
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Ship it" },
            { type: "hardBreak" },
            mention,
            { type: "text", text: " owns it" },
          ],
        },
        { type: "paragraph", content: [mention] },
      ],
    }),
    { type: "paragraph", content: [{ type: "text", text: "Agreed" }] },
  ],
};

describe("quote projection", () => {
  it("prefixes every quoted line and keeps mentions as segments", () => {
    expect(projectDocumentSegments(document)).toEqual([
      { type: "text", text: "> Quoting a post:\n" },
      { type: "text", text: "> Ship it" },
      { type: "text", text: "\n" },
      { type: "text", text: "> " },
      { type: "mention", attrs: mention.attrs },
      { type: "text", text: " owns it" },
      { type: "text", text: "\n" },
      { type: "text", text: "> " },
      { type: "mention", attrs: mention.attrs },
      { type: "text", text: "\n" },
      { type: "text", text: "Agreed" },
      { type: "text", text: "\n" },
    ]);
  });

  it("omits quotes from previews", () => {
    const text = projectPreviewSegments(document)
      .map((segment) => (segment.type === "text" ? segment.text : "@"))
      .join("");

    expect(text).toBe("Agreed\n");
  });
});
