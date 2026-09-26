import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { makeReferenceBlockNode } from "#isomorphic/externalReference/referenceBlock.ts";
import { projectDocumentSegments, projectPreviewSegments } from "#isomorphic/projection.ts";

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

  it("projects standard and custom emoji as text beside their neighbours", () => {
    const segments = projectDocumentSegments({
      type: "paragraph",
      content: [
        { type: "text", text: "Nice " },
        { type: "emoji", attrs: { name: "+1" } },
        { type: "text", text: " " },
        { type: "customEmoji", attrs: { id: "emoji-1", name: "party_parrot" } },
      ],
    });

    expect(segments).toEqual([
      { type: "text", text: "Nice " },
      { type: "text", text: "👍" },
      { type: "text", text: " " },
      { type: "text", text: ":party_parrot:" },
      { type: "text", text: "\n" },
    ]);
  });

  it("falls back to the shortcode for an unknown standard emoji name", () => {
    const segments = projectDocumentSegments({
      type: "paragraph",
      content: [{ type: "emoji", attrs: { name: "not_a_real_emoji" } }],
    });

    expect(segments).toEqual([
      { type: "text", text: ":not_a_real_emoji:" },
      { type: "text", text: "\n" },
    ]);
  });

  it("skips emoji nodes with invalid attrs", () => {
    const segments = projectDocumentSegments({
      type: "paragraph",
      content: [
        { type: "emoji" },
        { type: "emoji", attrs: { name: "" } },
        { type: "customEmoji", attrs: { name: "party_parrot" } },
        { type: "customEmoji", attrs: { id: "emoji-1", name: null } },
      ],
    });

    expect(segments).toEqual([{ type: "text", text: "\n" }]);
  });

  it("gives an emoji-only paragraph written content", () => {
    const segments = projectDocumentSegments({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "emoji", attrs: { name: "thumbsup" } }] }],
    });

    expect(segments).toContainEqual({ type: "text", text: "👍" });
  });

  it("projects a reference block as the chip text on its own line", () => {
    const url = "https://github.com/acme/repo/pull/123";
    const content = {
      type: "doc",
      content: [
        makeReferenceBlockNode({
          provider: "github",
          identifier: "acme/repo#123",
          url,
          title: null,
        }),
      ],
    };

    expect(projectDocumentSegments(content)).toEqual([
      { type: "text", text: `acme/repo#123 (${url})\n` },
    ]);
    expect(projectPreviewSegments(content)).toEqual([
      {
        type: "text",
        text: `acme/repo#123 (${url})\n`,
        marks: { bold: false, italic: false, strike: false, code: false },
      },
    ]);
  });
});
