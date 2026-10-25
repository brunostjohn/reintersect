import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Equal, Exit } from "effect";
import { BRUNO_CTX, createAllDbsLayer, FABIA_CTX, runMutator } from "#__test__/index";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { messageClientMutators, messageReactionClientMutators } from "#mutations/index";
import { QUEUED_BEHIND_REFUSAL, STAGED_MESSAGE_REFUSAL } from "#mutations/stagedMessages";

const STAGED_UPLOADS = [
  {
    localId: "local-memo",
    deviceId: "device-test",
    kind: "voice",
    fileName: "memo.webm",
    mimeType: "audio/webm",
    size: 2048,
    durationMs: 42_000,
    peaks: [0.2, 0.6, 0.4],
  },
] as const;

const PUBLISHED_CONTENT = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Listen to this" }] },
    {
      type: "voiceMemo",
      attrs: {
        id: "upload-memo",
        durationMs: 42_000,
        peaks: [0.2],
        mimeType: "audio/webm",
        size: 2048,
      },
    },
  ],
};

const stillUploading = Exit.fail(new NotAllowedException({ message: STAGED_MESSAGE_REFUSAL }));

const createArgs = (createdAt = Date.now()) => ({
  id: createId(),
  content: textDocument("Listen to this"),
  toMemberId: FABIA_MEMBER_ID,
  createdAt,
  conversationId: createId(),
  reverseConversationId: createId(),
});

const sendStaged = Effect.fn("test.sendStagedDm")(function* (toMemberId = FABIA_MEMBER_ID) {
  const args = {
    ...createArgs(Date.now() - 60_000),
    toMemberId,
    uploadStaged: true,
    stagedUploads: STAGED_UPLOADS,
  };

  yield* runMutator(messageClientMutators.create, { args, ctx: BRUNO_CTX });

  return args;
});

const queueArgs = (queuedBehind: string) => ({
  ...createArgs(Date.now() - 30_000),
  content: textDocument("And this"),
  uploadStaged: true,
  stagedUploads: [],
  queuedBehind,
});

const notQueueable = Exit.fail(
  new InvalidArgumentException({ argumentName: "queuedBehind", message: QUEUED_BEHIND_REFUSAL }),
);

const conversationsOfPair = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.memberChatConversation.findMany({
    where: {
      OR: [
        { fromMemberId: BRUNO_MEMBER_ID, toMemberId: FABIA_MEMBER_ID },
        { fromMemberId: FABIA_MEMBER_ID, toMemberId: BRUNO_MEMBER_ID },
      ],
    },
    orderBy: { fromMemberId: "asc" },
    select: { fromMemberId: true, unreadCount: true, messageCount: true, eventCount: true },
  });
});

describe("[zero.client] message.create staged", () => {
  it.effect(
    "writes the message row only and leaves both conversations untouched",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const before = yield* conversationsOfPair;

        const staged = yield* sendStaged();

        const message = yield* db.memberChatMessage.findUniqueOrThrow({ where: { id: staged.id } });

        expect(message).toMatchObject({
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
          uploadStaged: true,
          publishedAt: null,
          stagedUploads: STAGED_UPLOADS,
        });
        expect(yield* conversationsOfPair).toEqual(before);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] message.create queued behind an upload", () => {
  it.effect(
    "stages a message with no uploads behind the caller's pending message to the same person",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const head = yield* sendStaged();
        const before = yield* conversationsOfPair;
        const queued = queueArgs(head.id);

        yield* runMutator(messageClientMutators.create, { args: queued, ctx: BRUNO_CTX });

        expect(
          yield* db.memberChatMessage.findUniqueOrThrow({
            where: { id: queued.id },
            select: { uploadStaged: true, stagedUploads: true, publishedAt: true },
          }),
        ).toEqual({ uploadStaged: true, stagedUploads: [], publishedAt: null });
        expect(yield* conversationsOfPair).toEqual(before);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a head that went to someone else, isn't the caller's, or already published",
    Effect.fn(
      function* () {
        const toAustin = yield* sendStaged(AUSTIN_MEMBER_ID);
        const published = yield* sendStaged();
        const fromFabia = {
          ...createArgs(),
          toMemberId: BRUNO_MEMBER_ID,
          uploadStaged: true,
          stagedUploads: STAGED_UPLOADS,
        };

        yield* runMutator(messageClientMutators.create, { args: fromFabia, ctx: FABIA_CTX });
        yield* runMutator(messageClientMutators.publishStaged, {
          args: {
            messageId: published.id,
            content: PUBLISHED_CONTENT,
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: BRUNO_CTX,
        });

        const send = (queuedBehind: string) =>
          runMutator(messageClientMutators.create, {
            args: queueArgs(queuedBehind),
            ctx: BRUNO_CTX,
          }).pipe(Effect.exit);

        expect(Equal.equals(yield* send(toAustin.id), notQueueable)).toBe(true);
        expect(Equal.equals(yield* send(fromFabia.id), notQueueable)).toBe(true);
        expect(Equal.equals(yield* send(published.id), notQueueable)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] message.publishStaged", () => {
  it.effect(
    "publishes at the end of the pair and counts it for both people",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const staged = yield* sendStaged();
        const later = createArgs();

        yield* runMutator(messageClientMutators.create, { args: later, ctx: BRUNO_CTX });

        const before = yield* conversationsOfPair;
        const laterRow = yield* db.memberChatMessage.findUniqueOrThrow({ where: { id: later.id } });

        yield* runMutator(messageClientMutators.publishStaged, {
          args: {
            messageId: staged.id,
            content: PUBLISHED_CONTENT,
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: BRUNO_CTX,
        });

        const message = yield* db.memberChatMessage.findUniqueOrThrow({ where: { id: staged.id } });
        const after = yield* conversationsOfPair;

        expect(message).toMatchObject({
          content: PUBLISHED_CONTENT,
          uploadStaged: false,
          stagedUploads: null,
        });
        expect(message.publishedAt?.getTime()).toBe(message.createdAt.getTime());
        expect(message.createdAt.getTime()).toBeGreaterThan(laterRow.createdAt.getTime());
        expect(after).toEqual(
          before.map((conversation) => ({
            ...conversation,
            unreadCount:
              conversation.fromMemberId === BRUNO_MEMBER_ID ? conversation.unreadCount + 1 : 0,
            messageCount: conversation.messageCount + 1,
            eventCount: conversation.eventCount + 1,
          })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "creates the pair's conversations when the staged message is the first one",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.memberChatConversation.deleteMany({
          where: {
            OR: [
              { fromMemberId: BRUNO_MEMBER_ID, toMemberId: FABIA_MEMBER_ID },
              { fromMemberId: FABIA_MEMBER_ID, toMemberId: BRUNO_MEMBER_ID },
            ],
          },
        });

        const staged = yield* sendStaged();

        expect(yield* conversationsOfPair).toEqual([]);

        const conversationId = createId();
        const reverseConversationId = createId();

        yield* runMutator(messageClientMutators.publishStaged, {
          args: {
            messageId: staged.id,
            content: PUBLISHED_CONTENT,
            conversationId,
            reverseConversationId,
          },
          ctx: BRUNO_CTX,
        });

        const recipient = yield* db.memberChatConversation.findUniqueOrThrow({
          where: { id: conversationId },
        });
        const sender = yield* db.memberChatConversation.findUniqueOrThrow({
          where: { id: reverseConversationId },
        });

        expect(recipient).toMatchObject({
          fromMemberId: BRUNO_MEMBER_ID,
          toMemberId: FABIA_MEMBER_ID,
          unreadCount: 1,
          messageCount: 1,
        });
        expect(sender).toMatchObject({
          fromMemberId: FABIA_MEMBER_ID,
          toMemberId: BRUNO_MEMBER_ID,
          unreadCount: 0,
          messageCount: 1,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses another member's staged message",
    Effect.fn(
      function* () {
        const staged = yield* sendStaged();

        const byFabia = yield* runMutator(messageClientMutators.publishStaged, {
          args: {
            messageId: staged.id,
            content: PUBLISHED_CONTENT,
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(byFabia)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] message.dropStaged", () => {
  it.effect(
    "deletes the caller's staged row and nothing else",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const staged = yield* sendStaged();
        const before = yield* conversationsOfPair;

        yield* runMutator(messageClientMutators.dropStaged, {
          args: { messageId: staged.id },
          ctx: FABIA_CTX,
        });

        expect(yield* db.memberChatMessage.findUnique({ where: { id: staged.id } })).not.toBeNull();

        yield* runMutator(messageClientMutators.dropStaged, {
          args: { messageId: staged.id },
          ctx: BRUNO_CTX,
        });

        expect(yield* db.memberChatMessage.findUnique({ where: { id: staged.id } })).toBeNull();
        expect(yield* conversationsOfPair).toEqual(before);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] staged direct message guards", () => {
  it.effect(
    "refuses edits, reactions, inline replies and deletes on a staged message",
    Effect.fn(
      function* () {
        const staged = yield* sendStaged();

        const edited = yield* runMutator(messageClientMutators.edit, {
          args: { id: staged.id, content: textDocument("Changed") },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const reacted = yield* runMutator(messageReactionClientMutators.create, {
          args: { emoji: "🎉", messageId: staged.id, id: createId(), createdAt: Date.now() },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);
        const replied = yield* runMutator(messageClientMutators.create, {
          args: {
            ...createArgs(),
            toMemberId: BRUNO_MEMBER_ID,
            replyToMessageId: staged.id,
          },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);
        const deleted = yield* runMutator(messageClientMutators.delete, {
          args: { id: staged.id },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(edited, stillUploading)).toBe(true);
        expect(Equal.equals(reacted, stillUploading)).toBe(true);
        expect(Equal.equals(replied, stillUploading)).toBe(true);
        expect(Equal.equals(deleted, stillUploading)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps the reader's read marker off a staged message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const sent = createArgs(Date.now() - 120_000);

        yield* runMutator(messageClientMutators.create, { args: sent, ctx: BRUNO_CTX });
        yield* sendStaged();
        yield* runMutator(messageClientMutators.readMessages, {
          args: { fromMemberId: BRUNO_MEMBER_ID },
          ctx: FABIA_CTX,
        });

        const conversation = yield* db.memberChatConversation.findFirstOrThrow({
          where: { fromMemberId: BRUNO_MEMBER_ID, toMemberId: FABIA_MEMBER_ID },
        });

        expect(conversation.lastReadMessageId).toBe(sent.id);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
