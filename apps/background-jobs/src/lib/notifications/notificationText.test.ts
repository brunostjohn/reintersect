import type { TiptapContentType } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Effect } from "effect";
import {
  conversationTitleParts,
  inline,
  NOTIFICATION_EXCERPT_MAX_LENGTH,
  notificationText,
  text,
} from "./notificationText";

const CUSTOM_EMOJI: JSONContent = { type: "customEmoji", attrs: { id: "emoji-1", name: "party" } };
const MENTION: JSONContent = {
  type: "mention",
  attrs: { itemType: "person", id: "member-1", text: "Fabia", emoji: null, contextLabel: null },
};

const paragraphs = (...content: JSONContent[][]): JSONContent => ({
  type: "doc",
  content: content.map((inlineContent) => ({ type: "paragraph", content: inlineContent })),
});

const expectValid = (type: TiptapContentType, document: JSONContent | undefined) =>
  Effect.gen(function* () {
    expect(document).toBeDefined();

    yield* validateTiptapDocument({ type, document });
  });

describe("notificationText", () => {
  it.effect("keeps plain-only text on the cheap path", () =>
    Effect.gen(function* () {
      const result = yield* notificationText(
        [
          text('Ada replied to "'),
          inline(paragraphs([{ type: "text", text: "Launch plan" }])),
          text('".'),
        ],
        { type: "title" },
      );

      expect(result).toStrictEqual({ plain: 'Ada replied to "Launch plan".', rich: undefined });
    }),
  );

  it.effect("splices a custom emoji title into a subject", () =>
    Effect.gen(function* () {
      const result = yield* notificationText(
        [
          text('Ada replied to "'),
          inline(paragraphs([{ type: "text", text: "Launch " }, CUSTOM_EMOJI])),
          text('".'),
        ],
        { type: "title" },
      );

      expect(result.plain).toBe('Ada replied to "Launch :party:".');
      expect(result.rich).toStrictEqual({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: 'Ada replied to "Launch ' },
              CUSTOM_EMOJI,
              { type: "text", text: '".' },
            ],
          },
        ],
      });
      yield* expectValid("title", result.rich);
    }),
  );

  it.effect("keeps mentions and preserved line breaks in a body", () =>
    Effect.gen(function* () {
      const result = yield* notificationText(
        [
          inline(
            paragraphs(
              [{ type: "text", text: "Hey " }, MENTION],
              [{ type: "text", text: "Ship it", marks: [{ type: "bold" }] }],
            ),
          ),
        ],
        { type: "comments", lineBreaks: "preserve" },
      );

      expect(result.plain).toBe("Hey @Fabia\nShip it");
      yield* expectValid("comments", result.rich);
    }),
  );

  it.effect("truncates long bodies with an ellipsis", () =>
    Effect.gen(function* () {
      const result = yield* notificationText(
        [inline(paragraphs([CUSTOM_EMOJI, { type: "text", text: ` ${"x".repeat(300)}` }]))],
        { type: "comments", maxLength: NOTIFICATION_EXCERPT_MAX_LENGTH },
      );

      expect(result.plain).toBe(`:party: ${"x".repeat(NOTIFICATION_EXCERPT_MAX_LENGTH - 2)}…`);
      yield* expectValid("comments", result.rich);
    }),
  );

  it.effect("shows a memo-only message as the memo, never the agent marker", () =>
    Effect.gen(function* () {
      const result = yield* notificationText(
        [
          inline({
            type: "doc",
            content: [
              {
                type: "voiceMemo",
                attrs: {
                  id: "upload-1",
                  durationMs: 64_000,
                  peaks: [],
                  mimeType: "audio/webm",
                  size: 1,
                },
              },
            ],
          }),
        ],
        { type: "comments", maxLength: NOTIFICATION_EXCERPT_MAX_LENGTH },
      );

      expect(result.plain).toBe("Voice memo (1:04)");
      expect(result.plain).not.toContain("asset:");
    }),
  );
});

describe("conversationTitleParts", () => {
  const EMPTY_TITLE: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };

  it.effect("keeps the written title as its document", () =>
    Effect.gen(function* () {
      const title = paragraphs([{ type: "text", text: "Launch plan" }]);
      const parts = yield* conversationTitleParts({ title, aiGeneratedTitle: "Machine title" });

      expect(parts).toEqual({ plain: "Launch plan", part: inline(title) });
    }),
  );

  it.effect("uses the machine title for a conversation derived from chat", () =>
    Effect.gen(function* () {
      const parts = yield* conversationTitleParts({
        title: EMPTY_TITLE,
        aiGeneratedTitle: "Weekly planning call moved to Tuesday at 10am",
      });
      const subject = yield* notificationText([text('Ada replied to "'), parts.part, text('".')], {
        type: "title",
      });

      expect(parts.plain).toBe("Weekly planning call moved to Tuesday at 10am");
      expect(subject.plain).toBe('Ada replied to "Weekly planning call moved to Tuesday at 10am".');
    }),
  );

  it.effect("falls back to the untitled label when the conversation has neither title", () =>
    Effect.gen(function* () {
      const parts = yield* conversationTitleParts({ title: EMPTY_TITLE, aiGeneratedTitle: null });

      expect(parts).toEqual({
        plain: "Untitled conversation",
        part: text("Untitled conversation"),
      });
    }),
  );
});
