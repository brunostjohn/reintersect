import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import {
  getContentStatus,
  getMentionedPersonIds,
  hasInteractiveNode,
  hasPlaceholderNode,
  trimJsonContent,
} from "./contentHelpers";

const doc = (content: JSONContent[] = []): JSONContent => ({ content, type: "doc" });
const paragraph = (text: string): JSONContent => ({
  content: [{ text, type: "text" }],
  type: "paragraph",
});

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
  describe("hasInteractiveNode", () => {
    it("returns false for missing or empty content", () => {
      expect(hasInteractiveNode(undefined)).toBe(false);
      expect(hasInteractiveNode(null)).toBe(false);
      expect(hasInteractiveNode(doc())).toBe(false);
    });

    it("finds interactive nodes nested inside content", () => {
      expect(hasInteractiveNode(doc([{ content: [{ type: "image" }], type: "paragraph" }]))).toBe(
        true,
      );
      expect(
        hasInteractiveNode(doc([{ content: [{ type: "codeBlock" }], type: "blockquote" }])),
      ).toBe(true);
      expect(hasInteractiveNode(doc([{ content: [{ type: "file" }], type: "paragraph" }]))).toBe(
        true,
      );
    });

    it("does not treat placeholders as interactive nodes", () => {
      expect(
        hasInteractiveNode(doc([{ type: "imagePlaceholder" }, { type: "filePlaceholder" }])),
      ).toBe(false);
    });
  });

  describe("hasPlaceholderNode", () => {
    it("finds placeholders nested inside content", () => {
      expect(
        hasPlaceholderNode(doc([{ content: [{ type: "imagePlaceholder" }], type: "paragraph" }])),
      ).toBe(true);
      expect(
        hasPlaceholderNode(doc([{ content: [{ type: "filePlaceholder" }], type: "paragraph" }])),
      ).toBe(true);
    });
  });

  describe("getContentStatus", () => {
    it("marks empty content as not ready", () => {
      expect(getContentStatus(doc())).toStrictEqual({
        hasInteractive: false,
        hasPlaceholder: false,
        isEmpty: true,
        ready: false,
      });
    });

    it("marks placeholder content as not ready", () => {
      expect(getContentStatus(doc([{ type: "imagePlaceholder" }]))).toStrictEqual({
        hasInteractive: false,
        hasPlaceholder: true,
        isEmpty: false,
        ready: false,
      });
    });

    it("marks interactive non-placeholder content as ready", () => {
      expect(getContentStatus(doc([{ type: "image" }]))).toStrictEqual({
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
          doc([
            paragraph("   "),
            paragraph("  Keep me  "),
            { content: [{ type: "hardBreak" }], type: "paragraph" },
          ]),
        ),
      ).toStrictEqual(doc([paragraph("Keep me")]));
    });

    it("preserves non-empty interior blocks", () => {
      expect(
        trimJsonContent(doc([paragraph(" First "), paragraph("   "), paragraph(" Last ")])),
      ).toStrictEqual(doc([paragraph("First "), paragraph("   "), paragraph(" Last")]));
    });

    it("keeps the space after marked text when trimming the last block", () => {
      const linked: JSONContent = {
        marks: [{ attrs: { href: "https://example.com" }, type: "link" }],
        text: "embedding distribution",
        type: "text",
      };

      expect(
        trimJsonContent(
          doc([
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
        doc([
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
      const input = doc([paragraph("  Keep me  "), paragraph("  Trailing  ")]);

      trimJsonContent(input);

      expect(input).toStrictEqual(doc([paragraph("  Keep me  "), paragraph("  Trailing  ")]));
    });
  });
});
