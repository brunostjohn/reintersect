import type { ChatAttachment } from "./message.ts";
import { describe, expect, it } from "vitest";
import { MODEL_TEXT_HEAD, modelText } from "./modelText.ts";

const GRIN = "\u{1F600}";

const textOnly = (text: string) => modelText({ text, attachments: [] });

const doc = (attachment: Omit<ChatAttachment, "kind">): ChatAttachment => ({
  kind: "doc",
  ...attachment,
});

describe("modelText golden cases", () => {
  it("keeps an emoji whole when it is the last code point of the head", () => {
    const text = `${"a".repeat(MODEL_TEXT_HEAD - 1)}${GRIN}tail`;

    expect(textOnly(text)).toBe(`${"a".repeat(MODEL_TEXT_HEAD - 1)}${GRIN}…`);
  });

  it("drops an emoji that starts just past the head", () => {
    expect(textOnly(`${"a".repeat(MODEL_TEXT_HEAD)}${GRIN}`)).toBe(
      `${"a".repeat(MODEL_TEXT_HEAD)}…`,
    );
  });

  it("leaves text of exactly 600 code points untouched even when UTF-16 runs longer", () => {
    const text = `${"a".repeat(MODEL_TEXT_HEAD - 1)}${GRIN}`;

    expect(text.length).toBe(MODEL_TEXT_HEAD + 1);
    expect(textOnly(text)).toBe(text);
  });

  it("keeps whitespace as written", () => {
    expect(textOnly("line one\n\n  line two\t")).toBe("line one\n\n  line two\t");
  });

  it("writes a doc with a name and no caption", () => {
    expect(modelText({ text: "see this", attachments: [doc({ name: "spec.pdf" })] })).toBe(
      "see this\n[doc: spec.pdf]",
    );
  });

  it("writes a doc with a caption and no name", () => {
    expect(modelText({ text: "see this", attachments: [doc({ caption: "pricing draft" })] })).toBe(
      "see this\n[doc] pricing draft",
    );
  });

  it("writes a bare doc line when the doc has neither", () => {
    expect(modelText({ text: "", attachments: [doc({})] })).toBe("[doc]");
  });

  it("appends one line per doc in order, after a truncated head, skipping other kinds", () => {
    expect(
      modelText({
        text: `${"b".repeat(MODEL_TEXT_HEAD)}more`,
        attachments: [
          doc({ name: "spec.pdf", caption: "v2 of the spec" }),
          { kind: "image", name: "screenshot.png" },
          doc({ name: "notes.md" }),
        ],
      }),
    ).toBe(`${"b".repeat(MODEL_TEXT_HEAD)}…\n[doc: spec.pdf] v2 of the spec\n[doc: notes.md]`);
  });

  it("drops the empty head when a message is only docs", () => {
    expect(
      modelText({
        text: "",
        attachments: [doc({ name: "a.pdf" }), doc({ caption: "second" })],
      }),
    ).toBe("[doc: a.pdf]\n[doc] second");
  });
});
