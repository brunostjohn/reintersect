import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { projectDocumentSegments } from "#isomorphic/projection.ts";

const document: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Ping " },
        { type: "mention", attrs: { itemType: "person", id: "member-1", text: "Fabia" } },
        { type: "text", text: " about " },
        {
          type: "mention",
          attrs: { itemType: "post", id: "post-1", text: "Launch brief", contextLabel: "Circle" },
        },
        { type: "hardBreak" },
        { type: "mention", attrs: { itemType: "person", id: null, text: "Ghost" } },
      ],
    },
    {
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "mention",
                  attrs: { itemType: "circle", id: "circle-1", text: "All Hands", emoji: "👩‍💻" },
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

describe("projectDocumentSegments", () => {
  it("yields typed mention segments, fallbacks, and traversal text", () => {
    const segments = projectDocumentSegments(document);

    expect(segments).toEqual([
      { type: "text", text: "Ping " },
      {
        type: "mention",
        attrs: {
          itemType: "person",
          id: "member-1",
          text: "Fabia",
          emoji: null,
          contextLabel: null,
        },
      },
      { type: "text", text: " about " },
      {
        type: "mention",
        attrs: {
          itemType: "post",
          id: "post-1",
          text: "Launch brief",
          emoji: null,
          contextLabel: "Circle",
        },
      },
      { type: "text", text: "\n" },
      { type: "text", text: "@Ghost" },
      { type: "text", text: "\n" },
      { type: "text", text: "- " },
      {
        type: "mention",
        attrs: {
          itemType: "circle",
          id: "circle-1",
          text: "All Hands",
          emoji: "👩‍💻",
          contextLabel: null,
        },
      },
      { type: "text", text: "\n" },
      { type: "text", text: "\n" },
    ]);
  });

  it("keeps unknown nodes traversable and drops textless text nodes", () => {
    const segments = projectDocumentSegments({
      type: "customWrapper",
      content: [{ type: "text" }, { type: "text", text: "kept" }],
    });

    expect(segments).toEqual([{ type: "text", text: "kept" }]);
  });
});
