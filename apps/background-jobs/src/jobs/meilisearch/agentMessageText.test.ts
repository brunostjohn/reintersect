import { describe, expect, it } from "@effect/vitest";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import { SYSTEM_METADATA_SENTINEL } from "@reintersect/effect/utils";
import { Effect } from "effect";
import {
  AGENT_MESSAGE_TEXT_MAX_CHARS,
  assistantMessageText,
  messageAssetText,
  safeMessageText,
  userMessageText,
} from "./agentMessageText";

const paragraph = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const LOGO_MESSAGE = {
  type: "doc",
  content: [
    ...paragraph("The new logo").content,
    { type: "image", attrs: { id: "asset-logo", title: "logo.png" } },
  ],
};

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
  it("joins the text segments and skips everything else", () => {
    const { segments } = transcriptRows({
      conversationId: "conversation-1",
      parentEvent: { id: "event-1", sortPath: "event-1" },
      message: {
        id: "assistant-1",
        parts: [
          { type: "text", text: "First" },
          { type: "reasoning", text: "hidden" },
          { type: "text", text: "  " },
          { type: "text", text: "Second" },
        ],
      },
      settled: true,
    });

    expect(assistantMessageText({ segments })).toBe("First\n\nSecond");
  });

  it("returns an empty string for a message without text segments", () => {
    expect(assistantMessageText({ segments: [] })).toBe("");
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

  it.effect("keeps file markers out of the message text", () =>
    Effect.gen(function* () {
      expect(yield* userMessageText(LOGO_MESSAGE)).toBe("The new logo");
    }),
  );
});

describe("messageAssetText", () => {
  it("names the message's images without their asset ids", () => {
    expect(messageAssetText({ content: LOGO_MESSAGE })).toBe('[image "logo.png"]');
  });
});
