import type { ChatAttachment } from "./message.ts";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { DESCRIPTION_MAX } from "./message.ts";
import { attachmentLine, MODEL_TEXT_HEAD, modelText } from "./modelText.ts";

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

describe("modelText descriptions", () => {
  it("writes an image's caption and the text read from it, without its file name", () => {
    expect(
      modelText({
        text: "this again",
        attachments: [
          {
            kind: "image",
            name: "IMG_2041.png",
            caption: "A sign-in form with an error banner",
            text: "Session expired. Sign in again?",
          },
        ],
      }),
    ).toBe(
      'this again\n[image] A sign-in form with an error banner; text: "Session expired. Sign in again?"',
    );
  });

  it("writes a video with only a caption and a gif with only text", () => {
    expect(
      modelText({
        text: "",
        attachments: [
          { kind: "video", caption: "A screen recording of the export failing" },
          { kind: "gif", text: "SHIP IT" },
        ],
      }),
    ).toBe('[video] A screen recording of the export failing\n[gif] text: "SHIP IT"');
  });

  it("leaves an image out when nothing about it is known", () => {
    expect(modelText({ text: "look", attachments: [{ kind: "image", name: "a.png" }] })).toBe(
      "look",
    );
  });

  it("writes a doc and a file with an excerpt of their text after the name", () => {
    expect(
      modelText({
        text: "",
        attachments: [
          doc({ name: "limits.md", text: "Teams over 50 seats need approval" }),
          { kind: "file", name: "q3.pdf", text: "Q3 revenue grew 12%" },
          { kind: "file", name: "raw.bin" },
        ],
      }),
    ).toBe(
      '[doc: limits.md] text: "Teams over 50 seats need approval"\n[file: q3.pdf] text: "Q3 revenue grew 12%"',
    );
  });

  it("collapses whitespace and cuts each description at 300 code points", () => {
    const line = modelText({
      text: "",
      attachments: [{ kind: "image", caption: `line one\n\n  line two ${"x".repeat(400)}` }],
    });

    expect(line.startsWith("[image] line one line two x")).toBe(true);
    expect(line).toBe(`[image] ${`line one line two ${"x".repeat(400)}`.slice(0, 300)}…`);
  });

  it("counts the description cap in code points, so an emoji is never split or double-counted", () => {
    const line = modelText({
      text: "",
      attachments: [{ kind: "image", text: GRIN.repeat(DESCRIPTION_MAX + 20) }],
    });

    expect(line).toBe(`[image] text: "${GRIN.repeat(DESCRIPTION_MAX)}…"`);
    expect(Array.from(line.slice(`[image] text: "`.length, -2))).toHaveLength(DESCRIPTION_MAX);
  });

  it("writes one line per block after the attachments", () => {
    expect(
      modelText({
        text: "status?",
        attachments: [doc({ name: "plan.md" })],
        blocks: [
          { kind: "app", title: "Deploy approval", summary: "api to production, 2 of 3 approved" },
          { kind: "reference", title: "Fix login redirect", summary: "The fix Kai asked for" },
          { kind: "run", title: "Fix flaky export test", summary: "running" },
          { kind: "decision" },
        ],
      }),
    ).toBe(
      [
        "status?",
        "[doc: plan.md]",
        "[block app: Deploy approval] api to production, 2 of 3 approved",
        "[block reference: Fix login redirect] The fix Kai asked for",
        "[block run: Fix flaky export test] running",
        "[block decision]",
      ].join("\n"),
    );
  });

  it("writes a block's summary without a title", () => {
    expect(
      modelText({ text: "", attachments: [], blocks: [{ kind: "poll", summary: "Mon; Tue" }] }),
    ).toBe("[block poll] Mon; Tue");
  });
});

describe("attachmentLine", () => {
  it("is absent only for an attachment other than a doc that has nothing to say", () => {
    expect(Option.isNone(attachmentLine({ kind: "image", name: "a.png" }))).toBe(true);
    expect(Option.isNone(attachmentLine({ kind: "file", name: "a.zip" }))).toBe(true);
    expect(Option.getOrThrow(attachmentLine({ kind: "doc" }))).toBe("[doc]");
    expect(Option.getOrThrow(attachmentLine({ kind: "image", caption: "a cat" }))).toBe(
      "[image] a cat",
    );
  });
});
