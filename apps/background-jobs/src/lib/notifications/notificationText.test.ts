import type { TiptapContentType } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Effect } from "effect";
import {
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
});
