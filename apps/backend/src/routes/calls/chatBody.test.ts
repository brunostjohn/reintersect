import { describe, expect, it } from "@effect/vitest";
import { makeCallQuoteNode } from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";
import { decodeCallChatBody } from "./chatBody";

const paragraph = (...content: readonly object[]) => ({
  type: "doc",
  content: [{ type: "paragraph", content }],
});

const mention = {
  type: "mention",
  attrs: { id: "member-1", text: "Ada Lovelace", itemType: "person" },
};

describe("decodeCallChatBody", () => {
  it.effect("keeps a document with mentions and emoji as its serialized JSON", () =>
    Effect.gen(function* () {
      const document = paragraph({ type: "text", text: "Thanks " }, mention, {
        type: "text",
        text: " 🎉",
      });

      const body = yield* decodeCallChatBody(JSON.stringify(document));

      expect(JSON.parse(body)).toStrictEqual(document);
    }),
  );

  it.effect("keeps a document made of a custom emoji", () =>
    Effect.gen(function* () {
      const document = paragraph({ type: "customEmoji", attrs: { id: "emoji-1", name: "shipit" } });

      const body = yield* decodeCallChatBody(JSON.stringify(document));

      expect(JSON.parse(body)).toStrictEqual(document);
    }),
  );

  it.effect("keeps a call quote with its speakers in bold", () =>
    Effect.gen(function* () {
      const document = {
        type: "doc",
        content: [
          makeCallQuoteNode({
            source: {
              kind: "call",
              id: "call-1",
              postId: "post-1",
              fromSeq: 3,
              toSeq: 4,
              startMs: 12_000,
              spokenAt: 1_790_000_012_000,
            },
            turns: [
              { name: "Ada Lovelace", text: "No launch before the audit." },
              { name: "Grace Hopper", text: "Agreed." },
            ],
          }),
        ],
      };

      const body = yield* decodeCallChatBody(JSON.stringify(document));

      expect(JSON.parse(body)).toStrictEqual(document);
    }),
  );

  it.effect("refuses a custom emoji node without a valid name", () =>
    Effect.gen(function* () {
      const error = yield* decodeCallChatBody(
        JSON.stringify(
          paragraph(
            { type: "text", text: "Nice " },
            { type: "customEmoji", attrs: { id: "emoji-1", name: "Not Valid!" } },
          ),
        ),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallChatMessageInvalidError", reason: "invalid" });
    }),
  );

  it.effect("refuses a document without visible text", () =>
    Effect.gen(function* () {
      const error = yield* decodeCallChatBody(
        JSON.stringify(paragraph({ type: "text", text: "   " })),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallChatMessageInvalidError", reason: "empty" });
    }),
  );

  it.effect("refuses more than 2000 visible characters", () =>
    Effect.gen(function* () {
      const error = yield* decodeCallChatBody(
        JSON.stringify(paragraph({ type: "text", text: "a".repeat(2001) })),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({ reason: "tooLong" });
    }),
  );

  it.effect("refuses bodies that are not a chat document", () =>
    Effect.gen(function* () {
      const plain = yield* decodeCallChatBody("hello").pipe(Effect.flip);
      const image = yield* decodeCallChatBody(
        JSON.stringify({
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Look" }] },
            { type: "image", attrs: { id: "asset", src: "https://example.com/a.png" } },
          ],
        }),
      ).pipe(Effect.flip);
      const unknownNode = yield* decodeCallChatBody(
        JSON.stringify(paragraph({ type: "text", text: "Hi" }, { type: "blink" })),
      ).pipe(Effect.flip);

      expect(plain).toMatchObject({ reason: "invalid" });
      expect(image).toMatchObject({ reason: "invalid" });
      expect(unknownNode).toMatchObject({ reason: "invalid" });
    }),
  );

  it.effect("refuses a voice memo", () =>
    Effect.gen(function* () {
      const error = yield* decodeCallChatBody(
        JSON.stringify({
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Listen" }] },
            {
              type: "voiceMemo",
              attrs: {
                id: "upload",
                durationMs: 4000,
                peaks: [],
                mimeType: "audio/webm",
                size: 1024,
              },
            },
          ],
        }),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({ reason: "invalid" });
    }),
  );

  it.effect("refuses an app block", () =>
    Effect.gen(function* () {
      const error = yield* decodeCallChatBody(
        JSON.stringify({
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Deploy status" }] },
            {
              type: "integrationBlock",
              attrs: {
                blockId: "block_1",
                appId: "app_1",
                blockType: "deploy",
                title: "Deploy web",
                summary: "Ships main to production.",
              },
            },
          ],
        }),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallChatMessageInvalidError", reason: "invalid" });
    }),
  );

  it.effect("refuses a table", () =>
    Effect.gen(function* () {
      const cell = (type: string, text: string) => ({
        type,
        attrs: { colspan: 1, rowspan: 1, colwidth: null },
        content: [{ type: "paragraph", content: [{ type: "text", text }] }],
      });

      const error = yield* decodeCallChatBody(
        JSON.stringify({
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Pricing" }] },
            {
              type: "table",
              content: [
                { type: "tableRow", content: [cell("tableHeader", "Plan")] },
                { type: "tableRow", content: [cell("tableCell", "Team")] },
              ],
            },
          ],
        }),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "CallChatMessageInvalidError", reason: "invalid" });
    }),
  );
});
