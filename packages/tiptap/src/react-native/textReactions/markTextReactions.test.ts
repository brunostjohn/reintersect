import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { createTextAnchor, projectAnchorText } from "#isomorphic/anchor/index.ts";
import { markTextReactions, TEXT_REACTION_MARK_TYPE } from "./markTextReactions";

const text = (value: string): JSONContent => ({ type: "text", text: value });

const paragraph = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });

const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });

const anchorFor = (content: JSONContent, exact: string) => {
  const projected = projectAnchorText(content);
  const start = projected.indexOf(exact);

  return createTextAnchor({ text: projected, start, end: start + exact.length });
};

const stack = (emoji: string) => ({ emojis: [emoji], overflow: 0, count: 1 });

const marked = (
  value: string,
  key: string,
  marker: ReturnType<typeof stack> | null,
): JSONContent => ({
  ...text(value),
  marks: [{ type: TEXT_REACTION_MARK_TYPE, attrs: { key, marker } }],
});

describe("markTextReactions", () => {
  it("splits the anchored words out and marks the last piece", () => {
    const content = doc(paragraph(text("Ship the launch plan today")));
    const result = markTextReactions({
      content,
      targets: [{ key: "plan", anchor: anchorFor(content, "launch plan"), marker: stack("👍") }],
    });

    expect(result).toEqual(
      doc(paragraph(text("Ship the "), marked("launch plan", "plan", stack("👍")), text(" today"))),
    );
  });

  it("follows the anchor across blocks and leaves mentions untouched", () => {
    const mention: JSONContent = { type: "mention", attrs: { id: "member-1", text: "Ada" } };
    const content = doc(
      paragraph(text("Hello "), mention, text(" there")),
      paragraph(text("Next line")),
    );
    const result = markTextReactions({
      content,
      targets: [{ key: "span", anchor: anchorFor(content, "there\nNext"), marker: stack("🎉") }],
    });

    expect(result).toEqual(
      doc(
        paragraph(text("Hello "), mention, text(" "), marked("there", "span", null)),
        paragraph(marked("Next", "span", stack("🎉")), text(" line")),
      ),
    );
  });

  it("keeps quoted blocks out of the anchor text", () => {
    const quote: JSONContent = {
      type: "quote",
      attrs: {},
      content: [paragraph(text("quoted words"))],
    };
    const content = doc(quote, paragraph(text("own words")));
    const result = markTextReactions({
      content,
      targets: [{ key: "own", anchor: anchorFor(content, "own"), marker: stack("👀") }],
    });

    expect(result).toEqual(
      doc(quote, paragraph(marked("own", "own", stack("👀")), text(" words"))),
    );
  });

  it("returns the content unchanged when the anchor no longer resolves", () => {
    const content = doc(paragraph(text("Rewritten entirely")));
    const result = markTextReactions({
      content,
      targets: [
        {
          key: "gone",
          anchor: { exact: "launch plan", prefix: "", suffix: "", start: 4 },
          marker: stack("👍"),
        },
      ],
    });

    expect(result).toBe(content);
  });
});
