import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { NotificationsTest } from "@reintersect/background-jobs/test";
import { AUSTIN_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect } from "effect";
import {
  BRUNO_CTX,
  createFileUpload,
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { messageServerMutators } from "#mutations/server/message";

interface SendOptions {
  readonly id: string;
  readonly content: object;
  readonly replyToMessageId?: string;
}

const send = ({ id, content, replyToMessageId }: SendOptions) =>
  runMutator(messageServerMutators.create, {
    args: {
      id,
      content,
      toMemberId: FABIA_MEMBER_ID,
      createdAt: Date.now(),
      conversationId: createId(),
      reverseConversationId: createId(),
      ...(replyToMessageId === undefined ? {} : { replyToMessageId }),
    },
    ctx: BRUNO_CTX,
  });

const dmSentEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return events.filter(({ event }) => event === "dm_sent");
});

describe("[zero.server] message.create DM parity", () => {
  it.effect(
    "links an uploaded file to the message and counts it in dm_sent",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const photo = yield* createFileUpload({ mimeType: "image/png" });
        const id = createId();

        yield* send({
          id,
          content: {
            type: "doc",
            content: [
              { type: "paragraph", content: [{ type: "text", text: "Look" }] },
              { type: "image", attrs: { id: photo.id, src: photo.id } },
            ],
          },
        });

        expect(yield* db.fileUpload.findUniqueOrThrow({ where: { id: photo.id } })).toMatchObject({
          uploadLocation: "Message",
          locationId: id,
          memberChatMessageId: id,
        });
        expect(yield* dmSentEvents).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({
              message_id: id,
              target_member_id: FABIA_MEMBER_ID,
              has_inline_reply: false,
              attachment_count: 1,
            }),
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "reports an inline reply in dm_sent",
    Effect.fn(
      function* () {
        const targetId = createId();
        const replyId = createId();

        yield* send({ id: targetId, content: validParagraphContent });
        yield* send({ id: replyId, content: validParagraphContent, replyToMessageId: targetId });

        expect(yield* dmSentEvents).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({ message_id: targetId, has_inline_reply: false }),
          }),
          expect.objectContaining({
            properties: expect.objectContaining({ message_id: replyId, has_inline_reply: true }),
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "never notifies someone outside the pair who was mentioned",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const notifications = yield* NotificationsTest;

        const id = createId();
        yield* send({
          id,
          content: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [
                  {
                    type: "mention",
                    attrs: { id: AUSTIN_MEMBER_ID, itemType: "person", text: "Austin" },
                  },
                ],
              },
            ],
          },
        });

        expect((yield* db.memberChatMessage.findUniqueOrThrow({ where: { id } })).content).toEqual({
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "@Austin" }] }],
        });
        expect(yield* notifications.getScheduledNotifications).toEqual([
          expect.objectContaining({ id: "new-direct-message", payload: { messageId: id } }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
