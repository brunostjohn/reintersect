import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { analyzeMobileEditability, splitTrailingAttachments } from "./editability";
import {
  blockquote,
  bulletList,
  codeBlock,
  doc,
  emoji,
  heading,
  listItem,
  mention,
  orderedList,
  p,
  text,
} from "./testFixtures";

const image = (id: string): JSONContent => ({ attrs: { id, src: id }, type: "image" });
const file = (id: string): JSONContent => ({ attrs: { id, size: 1, title: "f" }, type: "file" });

const reasonsOf = (content: JSONContent): string[] => {
  const result = analyzeMobileEditability(content);
  return result.editable ? [] : result.reasons.map((reason) => reason._tag);
};

describe("splitTrailingAttachments", () => {
  it("extracts the maximal attachment suffix", () => {
    const split = splitTrailingAttachments(
      doc(p(text("body")), image("i1"), file("f1"), image("i2")),
    );
    expect(split.body).toStrictEqual(doc(p(text("body"))));
    expect(split.trailingAttachments).toStrictEqual([image("i1"), file("f1"), image("i2")]);
  });

  it("keeps mid-document attachments in the body", () => {
    const split = splitTrailingAttachments(doc(image("i1"), p(text("after")), image("i2")));
    expect(split.body).toStrictEqual(doc(image("i1"), p(text("after"))));
    expect(split.trailingAttachments).toStrictEqual([image("i2")]);
  });
});

describe("analyzeMobileEditability", () => {
  it("accepts the full supported vocabulary with trailing attachments", () => {
    const result = analyzeMobileEditability(
      doc(
        heading(1, text("Title")),
        p(text("body ", "bold"), emoji("rocket"), mention({ id: "m1", text: "Ada" })),
        blockquote(p(text("q"))),
        codeBlock("code", "python"),
        bulletList(listItem(p(text("x")))),
        orderedList(listItem(p(text("y")))),
        image("i1"),
        file("f1"),
      ),
    );

    expect(result.editable).toBe(true);
    if (result.editable) {
      expect(result.trailingAttachments).toHaveLength(2);
      expect(result.body.content).toHaveLength(6);
    }
  });

  it.each<[string, JSONContent, string]>([
    ["mid-document image", doc(image("i"), p(text("after"))), "inlineImage"],
    ["mid-document file", doc(file("f"), p(text("after"))), "inlineFile"],
    [
      "horizontal rule",
      doc(p(text("a")), { type: "horizontalRule" }, p(text("b"))),
      "horizontalRule",
    ],
    [
      "nested list",
      doc(
        bulletList({
          content: [p(text("a")), bulletList(listItem(p(text("b"))))],
          type: "listItem",
        }),
      ),
      "nestedList",
    ],
    [
      "multi-block list item",
      doc(bulletList({ content: [p(text("a")), p(text("b"))], type: "listItem" })),
      "multiBlockListItem",
    ],
    [
      "blockquote with non-paragraph child",
      doc({ content: [codeBlock("x")], type: "blockquote" }),
      "blockquoteNonParagraphChild",
    ],
    [
      "ordered list start",
      doc({ attrs: { start: 5 }, content: [listItem(p(text("x")))], type: "orderedList" }),
      "orderedListStart",
    ],
    ["heading level 4", doc(heading(4, text("x"))), "unsupportedHeadingLevel"],
    ["unknown emoji", doc(p(emoji("definitely-not-real"))), "unknownEmoji"],
    ["placeholder", doc({ attrs: { id: "p1" }, type: "imagePlaceholder" }), "placeholderNode"],
    ["unknown node", doc({ type: "table" }), "unknownNode"],
    [
      "unknown mark",
      doc(p({ marks: [{ type: "highlight" }], text: "x", type: "text" })),
      "unknownMark",
    ],
  ])("blocks %s", (_label, content, expectedReason) => {
    expect(reasonsOf(content)).toContain(expectedReason);
  });

  it("collects every distinct reason, deduplicated", () => {
    const result = analyzeMobileEditability(
      doc(
        { type: "horizontalRule" },
        { type: "horizontalRule" },
        heading(5, text("x")),
        image("i"),
        p(text("end")),
      ),
    );

    expect(result.editable).toBe(false);
    if (!result.editable) {
      expect(result.reasons).toStrictEqual([
        { _tag: "horizontalRule" },
        { _tag: "unsupportedHeadingLevel", level: 5 },
        { _tag: "inlineImage" },
      ]);
    }
  });

  it("treats an attachments-only document as editable with an empty body", () => {
    const result = analyzeMobileEditability(doc(image("i1")));
    expect(result.editable).toBe(true);
    if (result.editable) {
      expect(result.body).toStrictEqual(doc());
      expect(result.trailingAttachments).toStrictEqual([image("i1")]);
    }
  });
});
