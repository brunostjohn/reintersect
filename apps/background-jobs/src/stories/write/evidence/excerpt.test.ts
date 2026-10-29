import { describe, expect, it } from "@effect/vitest";
import { voiceMemoPendingMarker } from "@reintersect/tiptap/isomorphic";
import { renderVoiceMemoText } from "@reintersect/voice";
import { Array, HashMap } from "effect";
import { NO_STORY_MEMOS } from "#stories/units/memos";
import {
  contentExcerpt,
  cutExcerpt,
  joinSentences,
  markdownExcerpt,
  markdownToPlainText,
  messageExcerpt,
  STORY_EVIDENCE_ELLIPSIS,
  STORY_EVIDENCE_EXCERPT_MAX_CHARS,
} from "./excerpt.ts";

const MEMO = {
  assetId: "upload-memo",
  durationMs: 102_000,
  headline: "Pricing floor",
  gist: "The floor stays at forty.",
  lines: [
    { startMs: 3000, speakerName: "Sam Lee (probably)", external: true, text: "Forty it is." },
  ],
};

const charCount = (text: string) => Array.fromIterable(text).length;

describe("cutExcerpt", () => {
  it("collapses whitespace and keeps short text whole", () => {
    expect(cutExcerpt("  Ship \n\n the   beta\ton Friday  ")).toBe("Ship the beta on Friday");
  });

  it("cuts long text on a word boundary and ends it with an ellipsis", () => {
    const text = Array.join(
      Array.makeBy(120, (index) => `word${index}`),
      " ",
    );
    const excerpt = cutExcerpt(text);
    const kept = excerpt.slice(0, -STORY_EVIDENCE_ELLIPSIS.length);

    expect(charCount(excerpt)).toBeLessThanOrEqual(STORY_EVIDENCE_EXCERPT_MAX_CHARS);
    expect(excerpt.endsWith(STORY_EVIDENCE_ELLIPSIS)).toBe(true);
    expect(text.startsWith(kept)).toBe(true);
    expect(text.charAt(kept.length)).toBe(" ");
  });

  it("hard-cuts a single word longer than the limit", () => {
    expect(cutExcerpt("x".repeat(500))).toBe(
      `${"x".repeat(STORY_EVIDENCE_EXCERPT_MAX_CHARS - 1)}${STORY_EVIDENCE_ELLIPSIS}`,
    );
  });

  it("drops trailing punctuation before the ellipsis", () => {
    const text = `${"word ".repeat(79)}end, ${"tail".repeat(10)}`;

    expect(cutExcerpt(text).endsWith(`end${STORY_EVIDENCE_ELLIPSIS}`)).toBe(true);
  });

  it("counts characters rather than UTF-16 code units", () => {
    const excerpt = cutExcerpt("\u{1F680}".repeat(500));

    expect(charCount(excerpt)).toBe(STORY_EVIDENCE_EXCERPT_MAX_CHARS);
    expect(excerpt.endsWith(STORY_EVIDENCE_ELLIPSIS)).toBe(true);
  });
});

describe("markdownToPlainText", () => {
  it("strips headings, lists, emphasis, links, code and tables", () => {
    const markdown = [
      "## Plan",
      "",
      "- **Ship** the [beta](https://example.com/beta) on _Friday_",
      "- Keep `snake_case_name` as is",
      "",
      "| a | b |",
      "|---|---|",
      "| 1 | 2 |",
    ].join("\n");

    expect(markdownToPlainText(markdown)).toBe(
      "Plan Ship the beta on Friday Keep snake_case_name as is a b 1 2",
    );
  });

  it("keeps the text of code fences and quotes", () => {
    expect(markdownToPlainText("> Ana said\n\n```ts\nshipIt()\n```")).toBe("Ana said shipIt()");
  });
});

describe("contentExcerpt", () => {
  it("renders mentions as names through the plain-text projection", () => {
    const content = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "mention", attrs: { id: "member_ana", text: "Ana" } },
            { type: "text", text: " can you take the launch?" },
          ],
        },
      ],
    };

    expect(contentExcerpt({ content, memos: NO_STORY_MEMOS })).toBe(
      "@Ana can you take the launch?",
    );
  });

  it("returns an empty excerpt for empty content", () => {
    expect(contentExcerpt({ content: null, memos: NO_STORY_MEMOS })).toBe("");
  });

  it("reads a memo as its transcript, without the audio's asset id", () => {
    const content = {
      type: "doc",
      content: [
        {
          type: "voiceMemo",
          attrs: {
            id: "upload-memo",
            durationMs: 102_000,
            peaks: [],
            mimeType: "audio/webm",
            size: 1,
          },
        },
      ],
    };
    const memos = HashMap.make(["upload-memo", renderVoiceMemoText({ ...MEMO, status: "ready" })]);

    expect(contentExcerpt({ content, memos })).toBe(
      '[voice memo 1:42 "Pricing floor"] Summary: The floor stays at forty. [0:03] Sam Lee (probably) (external): Forty it is.',
    );
  });
});

describe("voice memo markers", () => {
  const pending = renderVoiceMemoText({ ...MEMO, status: "pending" });
  const failed = renderVoiceMemoText({ ...MEMO, status: "failed" });
  const missing = voiceMemoPendingMarker({ id: "upload-memo", durationMs: 102_000 });

  it.each([
    ["pending", pending],
    ["failed", failed],
    ["missing", missing],
  ])("drops a %s memo's marker from message excerpts", (_, marker) => {
    expect(messageExcerpt(marker)).toBe("");
    expect(messageExcerpt(`Listen to this\n${marker}`)).toBe("Listen to this");
  });

  it("drops pending markers from tool-read markdown and keeps a ready memo's words", () => {
    const ready = renderVoiceMemoText({ ...MEMO, status: "ready" });

    expect(markdownExcerpt(`Listen to this\n\n${pending}`)).toBe("Listen to this");
    expect(markdownExcerpt(ready)).toBe(
      '[voice memo 1:42 "Pricing floor"] Summary: The floor stays at forty. [0:03] Sam Lee (probably) (external): Forty it is.',
    );
  });
});

describe("joinSentences", () => {
  it("ends each part as a sentence and skips empty parts", () => {
    expect(joinSentences(["Pricing", "Seat price: $18 per seat.", " ", "Why: it moved?"])).toBe(
      "Pricing. Seat price: $18 per seat. Why: it moved?",
    );
  });
});
