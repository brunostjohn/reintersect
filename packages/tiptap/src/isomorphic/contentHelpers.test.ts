import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { documentNode, textParagraphNode } from "./contentBuilders";
import {
  getContentStatus,
  getMentionedPersonIds,
  getMentionedPostIds,
  hasInteractiveNode,
  hasPlaceholderNode,
  trimJsonContent,
} from "./contentHelpers";

describe("contentHelpers", () => {
  it("extracts unique person mentions across nested content documents", () => {
    const content = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "mention", attrs: { id: "member-1", itemType: "person" } },
            { type: "mention", attrs: { id: "circle-1", itemType: "circle" } },
            { type: "mention", attrs: { id: "member-1", itemType: "person" } },
          ],
        },
      ],
    };
    const title = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "mention", attrs: { id: "member-2", itemType: "person" } }],
        },
      ],
    };

    expect(getMentionedPersonIds(title, content)).toEqual(["member-2", "member-1"]);
  });

  it("extracts unique post mentions recursively and ignores other mention kinds", () => {
    const content = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "mention", attrs: { id: "post-1", itemType: "post" } },
            { type: "mention", attrs: { id: "member-1", itemType: "person" } },
            { type: "mention", attrs: { id: "circle-1", itemType: "circle" } },
            { type: "mention", attrs: { id: "post-1", itemType: "post" } },
          ],
        },
        {
          type: "blockquote",
          content: [
            {
              type: "paragraph",
              content: [{ type: "mention", attrs: { id: "post-2", itemType: "post" } }],
            },
          ],
        },
      ],
    };

    expect(getMentionedPostIds(content)).toEqual(["post-1", "post-2"]);
  });

  it("ignores malformed mention attrs when extracting post mentions", () => {
    const content = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "mention", attrs: { itemType: "post" } },
            { type: "mention", attrs: { id: "", itemType: "post" } },
            { type: "mention" },
            { type: "mention", attrs: { id: "post-3", itemType: "post" } },
          ],
        },
      ],
    };

    expect(getMentionedPostIds(undefined, null, content)).toEqual(["post-3"]);
  });

  describe("hasInteractiveNode", () => {
    it("returns false for missing or empty content", () => {
      expect(hasInteractiveNode(undefined)).toBe(false);
      expect(hasInteractiveNode(null)).toBe(false);
      expect(hasInteractiveNode(documentNode())).toBe(false);
    });

    it("finds interactive nodes nested inside content", () => {
      expect(
        hasInteractiveNode(documentNode([{ content: [{ type: "image" }], type: "paragraph" }])),
      ).toBe(true);
      expect(
        hasInteractiveNode(
          documentNode([{ content: [{ type: "codeBlock" }], type: "blockquote" }]),
        ),
      ).toBe(true);
      expect(
        hasInteractiveNode(documentNode([{ content: [{ type: "file" }], type: "paragraph" }])),
      ).toBe(true);
    });

    it("does not treat placeholders as interactive nodes", () => {
      expect(
        hasInteractiveNode(
          documentNode([{ type: "imagePlaceholder" }, { type: "filePlaceholder" }]),
        ),
      ).toBe(false);
    });
  });

  describe("hasPlaceholderNode", () => {
    it("finds placeholders nested inside content", () => {
      expect(
        hasPlaceholderNode(
          documentNode([{ content: [{ type: "imagePlaceholder" }], type: "paragraph" }]),
        ),
      ).toBe(true);
      expect(
        hasPlaceholderNode(
          documentNode([{ content: [{ type: "filePlaceholder" }], type: "paragraph" }]),
        ),
      ).toBe(true);
    });
  });

  describe("getContentStatus", () => {
    it("marks empty content as not ready", () => {
      expect(getContentStatus(documentNode())).toStrictEqual({
        hasInteractive: false,
        hasPlaceholder: false,
        isEmpty: true,
        ready: false,
      });
    });

    it("marks placeholder content as not ready", () => {
      expect(getContentStatus(documentNode([{ type: "imagePlaceholder" }]))).toStrictEqual({
        hasInteractive: false,
        hasPlaceholder: true,
        isEmpty: false,
        ready: false,
      });
    });

    it("marks interactive non-placeholder content as ready", () => {
      expect(getContentStatus(documentNode([{ type: "image" }]))).toStrictEqual({
        hasInteractive: true,
        hasPlaceholder: false,
        isEmpty: false,
        ready: true,
      });
    });
  });

  describe("trimJsonContent", () => {
    it("removes leading and trailing empty paragraphs", () => {
      expect(
        trimJsonContent(
          documentNode([
            textParagraphNode("   "),
            textParagraphNode("  Keep me  "),
            { content: [{ type: "hardBreak" }], type: "paragraph" },
          ]),
        ),
      ).toStrictEqual(documentNode([textParagraphNode("Keep me")]));
    });

    it("preserves non-empty interior blocks", () => {
      expect(
        trimJsonContent(
          documentNode([
            textParagraphNode(" First "),
            textParagraphNode("   "),
            textParagraphNode(" Last "),
          ]),
        ),
      ).toStrictEqual(
        documentNode([
          textParagraphNode("First "),
          textParagraphNode("   "),
          textParagraphNode(" Last"),
        ]),
      );
    });

    it("keeps the space after marked text when trimming the last block", () => {
      const linked: JSONContent = {
        marks: [{ attrs: { href: "https://example.com" }, type: "link" }],
        text: "embedding distribution",
        type: "text",
      };

      expect(
        trimJsonContent(
          documentNode([
            {
              content: [
                { text: "tweaking the ", type: "text" },
                linked,
                { text: " for Meilisearch  ", type: "text" },
              ],
              type: "paragraph",
            },
          ]),
        ),
      ).toStrictEqual(
        documentNode([
          {
            content: [
              { text: "tweaking the ", type: "text" },
              linked,
              { text: " for Meilisearch", type: "text" },
            ],
            type: "paragraph",
          },
        ]),
      );
    });

    it("does not mutate the input content", () => {
      const input = documentNode([
        textParagraphNode("  Keep me  "),
        textParagraphNode("  Trailing  "),
      ]);

      trimJsonContent(input);

      expect(input).toStrictEqual(
        documentNode([textParagraphNode("  Keep me  "), textParagraphNode("  Trailing  ")]),
      );
    });
  });
});
