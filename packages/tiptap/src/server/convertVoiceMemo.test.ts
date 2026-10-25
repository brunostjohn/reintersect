import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { Effect, HashMap } from "effect";
import { voiceMemoNode } from "#isomorphic/voiceMemo/index.ts";
import { convertToMarkdown, convertToPlainText } from "./convert";

const memo = voiceMemoNode({
  id: "upload-memo",
  durationMs: 102_000,
  peaks: [0.1, 0.8, 0.4],
  mimeType: "audio/webm",
  size: 48_000,
});

const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });

const said = doc({ type: "paragraph", content: [{ type: "text", text: "Listen to this" }] }, memo);

const transcriptLines = [
  '[voice memo 1:42 "Pricing floor for Acme" asset:upload-memo]',
  "Summary: The floor stays at forty.",
  "[0:03] Bruno St John: The floor is forty.",
  "[0:41] Sam Lee (external): Fine by us.",
];

const transcript = transcriptLines.join("\n");

const voiceMemos = HashMap.make(["upload-memo", transcript]);

const PENDING = "[voice memo 1:42 asset:upload-memo, transcript pending]";

const STAND_IN = "Voice memo (1:42)";

describe("voice memos in plain text", () => {
  it.effect.each(["comments", "messages"] as const)(
    "reads a %s memo as its resolved transcript",
    (type) =>
      Effect.gen(function* () {
        expect(yield* convertToPlainText(type, said, { voiceMemos })).toBe(
          `Listen to this\n\n${transcript}`,
        );
      }),
  );

  it.effect("writes the same transcript with asset markers on", () =>
    Effect.gen(function* () {
      expect(yield* convertToPlainText("comments", said, { assetMarkers: true, voiceMemos })).toBe(
        `Listen to this\n\n${transcript}`,
      );
    }),
  );

  it.effect("reads as the memo and its length when no memo texts are passed", () =>
    Effect.gen(function* () {
      expect(yield* convertToPlainText("comments", said)).toBe(`Listen to this\n\n${STAND_IN}`);
      expect(yield* convertToPlainText("messages", said, { assetMarkers: true })).toBe(
        `Listen to this\n\n${STAND_IN}`,
      );
    }),
  );

  it.effect("falls back to the pending marker when the passed texts miss the memo", () =>
    Effect.gen(function* () {
      expect(
        yield* convertToPlainText("comments", said, {
          assetMarkers: true,
          voiceMemos: HashMap.make(["another-upload", transcript]),
        }),
      ).toBe(`Listen to this\n\n${PENDING}`);
    }),
  );

  it.effect("drops a memo whose attributes do not decode", () =>
    Effect.gen(function* () {
      const broken = doc({
        type: "voiceMemo",
        attrs: { id: "upload-memo", mimeType: "video/mp4" },
      });

      expect(yield* convertToPlainText("comments", broken, { voiceMemos })).toBe("");
    }),
  );
});

describe("voice memos in markdown", () => {
  it.effect("renders each transcript line as its own paragraph, brackets unescaped", () =>
    Effect.gen(function* () {
      expect(yield* convertToMarkdown("comments", said, { voiceMemos })).toBe(
        ["Listen to this", ...transcriptLines].join("\n\n"),
      );
    }),
  );

  it.effect("renders the pending marker when the passed texts miss the memo", () =>
    Effect.gen(function* () {
      expect(
        yield* convertToMarkdown("messages", said, {
          voiceMemos: HashMap.make(["another-upload", transcript]),
        }),
      ).toBe(`Listen to this\n\n${PENDING}`);
    }),
  );

  it.effect("renders the memo and its length without memo texts", () =>
    Effect.gen(function* () {
      expect(yield* convertToMarkdown("comments", said)).toBe(`Listen to this\n\n${STAND_IN}`);
    }),
  );

  it.effect("still escapes markdown outside a memo", () =>
    Effect.gen(function* () {
      const bracketed = doc(
        { type: "paragraph", content: [{ type: "text", text: "[draft] see below" }] },
        memo,
      );

      expect(yield* convertToMarkdown("comments", bracketed, { voiceMemos })).toBe(
        ["\\[draft\\] see below", ...transcriptLines].join("\n\n"),
      );
    }),
  );
});
