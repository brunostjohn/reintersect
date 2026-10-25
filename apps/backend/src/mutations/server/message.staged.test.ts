import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { NotificationsTest } from "@reintersect/background-jobs/test";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Array, Effect, Equal, Exit } from "effect";
import { vi } from "vitest";
import {
  BRUNO_CTX,
  createFileUpload,
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
} from "#__test__/index";
import { messageServerMutators } from "#mutations/server/message";
import { seedDmCallLine } from "#routes/calls/callTestFixtures";

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(true) };
});

const STAGED_UPLOADS = [
  {
    localId: "local-memo",
    deviceId: "device-test",
    kind: "voice",
    fileName: "memo.webm",
    mimeType: "audio/webm",
    size: 2048,
    durationMs: 42_000,
    peaks: [0.2, 0.6],
  },
] as const;

const memoContent = (memoId: string) => ({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Listen to this" }] },
    {
      type: "voiceMemo",
      attrs: {
        id: memoId,
        durationMs: 42_000,
        peaks: [0.2, 0.6],
        mimeType: "audio/webm",
        size: 2048,
      },
    },
  ],
});

const sendStaged = Effect.fn("test.sendStagedDm")(function* (
  content: JSONContent = textDocument("Listen to this"),
) {
  const id = createId();

  yield* runMutator(messageServerMutators.create, {
    args: {
      id,
      content,
      toMemberId: FABIA_MEMBER_ID,
      createdAt: Date.now() - 60_000,
      conversationId: createId(),
      reverseConversationId: createId(),
      uploadStaged: true,
      stagedUploads: STAGED_UPLOADS,
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

const audioUpload = (memberId = BRUNO_MEMBER_ID) =>
  createFileUpload({ fileName: "memo.webm", mimeType: "audio/webm", memberId }).pipe(
    Effect.map(({ id }) => id),
  );

const dmSentEvents = Effect.fn("test.dmSentEvents")(function* (messageId: string) {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return Array.filter(
    events,
    ({ event, properties }) => event === "dm_sent" && properties?.message_id === messageId,
  );
});

describe("[zero.server] message.create staged", () => {
  it.effect(
    "writes the staged row without notifying, capturing or recording memos",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const notifications = yield* NotificationsTest;

        const id = yield* sendStaged();

        expect(yield* db.memberChatMessage.findUniqueOrThrow({ where: { id } })).toMatchObject({
          uploadStaged: true,
          stagedUploads: STAGED_UPLOADS,
        });
        expect(yield* notifications.getScheduledNotifications).toEqual([]);
        expect(yield* dmSentEvents(id)).toEqual([]);
        expect(yield* db.voiceMemo.findMany({ where: { memberChatMessageId: id } })).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] message.create staged without text", () => {
  it.effect(
    "accepts uploads with no text and still refuses an empty send without uploads",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const id = yield* sendStaged({ type: "doc", content: [{ type: "paragraph" }] });
        const empty = yield* runMutator(messageServerMutators.create, {
          args: {
            id: createId(),
            content: { type: "doc", content: [{ type: "paragraph" }] },
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now() - 30_000,
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(yield* db.memberChatMessage.findUniqueOrThrow({ where: { id } })).toMatchObject({
          uploadStaged: true,
          stagedUploads: STAGED_UPLOADS,
        });
        expect(Exit.isFailure(empty)).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] message.publishStaged", () => {
  it.effect(
    "notifies, captures, places the memo upload and records the voice memo",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const notifications = yield* NotificationsTest;

        const memoId = yield* audioUpload();
        const id = yield* sendStaged();

        yield* runMutator(messageServerMutators.publishStaged, {
          args: {
            messageId: id,
            content: memoContent(memoId),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: BRUNO_CTX,
        });

        const message = yield* db.memberChatMessage.findUniqueOrThrow({ where: { id } });
        const upload = yield* db.fileUpload.findUniqueOrThrow({ where: { id: memoId } });

        expect(message).toMatchObject({ uploadStaged: false, stagedUploads: null });
        expect(message.publishedAt?.getTime()).toBe(message.createdAt.getTime());
        expect(upload).toMatchObject({ uploadLocation: "Message", locationId: id });
        expect(yield* db.voiceMemo.findMany({ where: { memberChatMessageId: id } })).toMatchObject([
          { fileUploadId: memoId, senderMemberId: BRUNO_MEMBER_ID },
        ]);
        expect(yield* notifications.getScheduledNotifications).toEqual([
          expect.objectContaining({ id: "new-direct-message", payload: { messageId: id } }),
        ]);
        expect(yield* dmSentEvents(id)).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({ message_id: id, attachment_count: 1 }),
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "validates the whole message and captures a call quote the staged text already held",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;

        const { callId, quote } = yield* seedDmCallLine({
          callerId: BRUNO_MEMBER_ID,
          calleeId: FABIA_MEMBER_ID,
        });
        const memoId = yield* audioUpload();
        const id = createId();
        const text = { type: "paragraph", content: [{ type: "text", text: "On the record." }] };

        yield* runMutator(messageServerMutators.create, {
          args: {
            id,
            content: { type: "doc", content: [quote, text] },
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now() - 60_000,
            conversationId: createId(),
            reverseConversationId: createId(),
            uploadStaged: true,
            stagedUploads: STAGED_UPLOADS,
          },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(messageServerMutators.publishStaged, {
          args: {
            messageId: id,
            content: { type: "doc", content: [quote, text, ...memoContent(memoId).content] },
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: BRUNO_CTX,
        });

        expect(yield* posthog.getCapturedEvents).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event: "call_quote_posted",
              properties: expect.objectContaining({
                call_id: callId,
                destination: "dm",
                $insert_id: `quote-${id}-0`,
              }),
            }),
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a memo upload that belongs to someone else",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const memoId = yield* audioUpload(FABIA_MEMBER_ID);
        const id = yield* sendStaged();

        const published = yield* runMutator(messageServerMutators.publishStaged, {
          args: {
            messageId: id,
            content: memoContent(memoId),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            published,
            Exit.fail(
              new InvalidArgumentException({
                argumentName: "content",
                message: "Every attachment must be one of your uploads that has finished",
              }),
            ),
          ),
        ).toBe(true);
        expect(yield* db.memberChatMessage.findUniqueOrThrow({ where: { id } })).toMatchObject({
          uploadStaged: true,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] message.dropStaged", () => {
  it.effect(
    "deletes the staged row and notifies no one",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const notifications = yield* NotificationsTest;

        const id = yield* sendStaged();

        yield* runMutator(messageServerMutators.dropStaged, {
          args: { messageId: id },
          ctx: BRUNO_CTX,
        });

        expect(yield* db.memberChatMessage.findUnique({ where: { id } })).toBeNull();
        expect(yield* notifications.getScheduledNotifications).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
