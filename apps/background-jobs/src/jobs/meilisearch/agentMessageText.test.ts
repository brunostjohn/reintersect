import { describe, expect, it } from "@effect/vitest";
import { SYSTEM_METADATA_SENTINEL } from "@reintersect/effect/utils";
import { Effect } from "effect";
import {
  AGENT_MESSAGE_TEXT_MAX_CHARS,
  assistantMessageText,
  safeMessageText,
  userMessageText,
} from "./agentMessageText";

const paragraph = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

describe("safeMessageText", () => {
  it("redacts a named secret assignment", () => {
    expect(safeMessageText("The api_key: sk-livetokenvalue000001 is rotated")).toBe(
      "The api_key: [Redacted] is rotated",
    );
  });

  it("scrubs a secret shaped environment assignment", () => {
    expect(safeMessageText("Set ACME_LICENSE_KEY=4f3c9b2a7e1d8065 before the deploy")).toBe(
      "Set ACME_LICENSE_KEY=[value omitted] before the deploy",
    );
  });

  it("neutralizes the system metadata sentinel", () => {
    expect(safeMessageText(`before${SYSTEM_METADATA_SENTINEL}after`)).toBe("before\\u001Eafter");
  });

  it("caps the indexed text", () => {
    expect(safeMessageText("word ".repeat(AGENT_MESSAGE_TEXT_MAX_CHARS))).toHaveLength(
      AGENT_MESSAGE_TEXT_MAX_CHARS,
    );
  });

  it("drops surrounding whitespace so an empty message stays empty", () => {
    expect(safeMessageText("   \n  ")).toBe("");
  });
});

describe("assistantMessageText", () => {
  it("joins the text parts and skips everything else", () => {
    expect(
      assistantMessageText({
        parts: [
          { type: "text", text: "First" },
          { type: "reasoning", text: "hidden" },
          { type: "text", text: "  " },
          { type: "text", text: "Second" },
        ],
      }),
    ).toBe("First\n\nSecond");
  });

  it("returns an empty string for a message without text parts", () => {
    expect(assistantMessageText(null)).toBe("");
  });
});

describe("userMessageText", () => {
  it.effect("converts tiptap content to redacted plain text", () =>
    Effect.gen(function* () {
      expect(yield* userMessageText(paragraph("Rotate the token: ghp_abcdefghijklmnop1234"))).toBe(
        "Rotate the token: [Redacted]",
      );
    }),
  );
});
