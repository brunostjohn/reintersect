import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  type ConversationType,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { TRANSCRIPT_FOOTER_ANCHOR, transcriptChildId } from "@reintersect/database/agentTranscript";
import { createUlid } from "@reintersect/database/ulid";
import { Effect, Exit, Option } from "effect";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import { aiQueueClientMutators } from "#mutations/ai/queue";

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const fabiaContext = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

const austinContext = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

const doc = (text: string) =>
  ({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  }) as PrismaJson.TiptapDocument;

const SEEDED_LAST_MESSAGE_AT = new Date("2026-01-01T00:00:00.000Z");

interface SeedQueueConversationOptions {
  readonly active?: boolean;
  readonly conversationType?: ConversationType;
}

const seedQueueConversation = Effect.fn("test.seedQueueConversation")(function* ({
  active,
  conversationType,
}: SeedQueueConversationOptions = {}) {
  const db = yield* PrismaService;

  const conversationId = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Queue fixtures",
      modelProvider: "OpenAICodex",
      modelId: "gpt-5",
      lastMessageAt: SEEDED_LAST_MESSAGE_AT,
      ...(conversationType !== undefined && { conversationType }),
      state: { create: { ...(active === true && { ongoingStreamId: createId() }) } },
    },
  });

  yield* db.sharedMemberToMemberAgentConversation.create({
    data: {
      id: createId(),
      memberId: FABIA_MEMBER_ID,
      conversationId,
      permission: "readWrite",
      grantedById: BRUNO_MEMBER_ID,
    },
  });

  return { conversationId };
});

const enqueue = (conversationId: string, position: string, ctx = brunoContext) => {
  const id = createId();

  return runMutator(aiQueueClientMutators.enqueueMessage, {
    args: { conversationId, id, content: doc(`queued ${position}`), position },
    ctx,
  }).pipe(Effect.as(id));
};

const pauseQueue = Effect.fn("test.pauseQueue")(function* (conversationId: string) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationState.update({
    where: { id: conversationId },
    data: { queuePausedAt: new Date() },
  });
});

const readState = Effect.fn("test.readQueueState")(function* (conversationId: string) {
  const db = yield* PrismaService;

  return yield* db.memberAgentConversationState.findUniqueOrThrow({
    where: { id: conversationId },
  });
});

const seedQueuedAttachment = Effect.fn("test.seedQueuedAttachment")(function* (
  queuedMessageId: string,
  userMessageId: string,
) {
  const db = yield* PrismaService;

  const file = yield* db.fileUpload.create({
    data: {
      id: createId(),
      fileName: "queued.png",
      mimeType: "image/png",
      fileSize: 1,
      memberId: FABIA_MEMBER_ID,
      locationId: userMessageId,
      bucket: "attachments",
      objectUrl: `unfinished/${userMessageId}/queued.png`,
      status: "Uploaded",
      agentAttachmentSource: "Drop",
    },
  });
  yield* db.memberAgentConversationQueuedMessage.update({
    where: { id: queuedMessageId },
    data: { attachmentIds: [file.id] },
  });

  return file.id;
});

const startGenerationArgs = (conversationId: string) => {
  const now = Date.now();

  return {
    conversationId,
    streamId: createId(),
    eventId: createUlid(now),
    assistantMessageId: createId(),
    assistantEventId: createUlid(now + 1),
    participantId: createId(),
    startedAt: now,
    modelProvider: "OpenAICodex" as const,
    modelId: "gpt-5",
  };
};

const notAllowed = (message: string) => ({ _tag: "NotAllowedException", message });

describe("[zero.client] ai queue", () => {
  it.effect(
    "brings an archived conversation back when a message is queued",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { conversationId } = yield* seedQueueConversation({ active: true });

        yield* db.memberAgentConversation.update({
          where: { id: conversationId },
          data: { archivedAt: new Date() },
        });

        yield* enqueue(conversationId, "a1", fabiaContext);

        const conversation = yield* db.memberAgentConversation
          .findFirst({ where: { id: conversationId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(conversation.archivedAt).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "queues an attributed pending row for a writable grantee",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { conversationId } = yield* seedQueueConversation({ active: true });
        const rowId = yield* enqueue(conversationId, "a1", fabiaContext);

        const row = yield* db.memberAgentConversationQueuedMessage
          .findFirst({ where: { id: rowId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(row.kind).toBe("Queued");
        expect(row.status).toBe("Pending");
        expect(row.authorId).toBe(FABIA_MEMBER_ID);
        expect(row.position).toBe("a1");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "re-appends a stale position behind the current tail",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { conversationId } = yield* seedQueueConversation({ active: true });
        yield* enqueue(conversationId, "a1");
        const staleId = yield* enqueue(conversationId, "a0");

        const stale = yield* db.memberAgentConversationQueuedMessage
          .findFirst({ where: { id: staleId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(stale.position > "a1").toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses queue writes from a member without a grant",
    Effect.fn(
      function* () {
        const { conversationId } = yield* seedQueueConversation({ active: true });

        const result = yield* runMutator(aiQueueClientMutators.enqueueMessage, {
          args: { conversationId, id: createId(), content: doc("intruder"), position: "a1" },
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "You don't have access to this conversation." }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets any writable member remove any pending row",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { conversationId } = yield* seedQueueConversation({ active: true });
        const rowId = yield* enqueue(conversationId, "a1", brunoContext);

        const result = yield* runMutator(aiQueueClientMutators.removeQueuedMessage, {
          args: { conversationId, id: rowId },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const row = yield* db.memberAgentConversationQueuedMessage.findFirst({
          where: { id: rowId },
        });

        expect(row).toBe(null);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "reorders with the caller's key when it still fits between its neighbours",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { conversationId } = yield* seedQueueConversation({ active: true });
        const firstId = yield* enqueue(conversationId, "a1");
        const secondId = yield* enqueue(conversationId, "a2");
        const thirdId = yield* enqueue(conversationId, "a3");

        const result = yield* runMutator(aiQueueClientMutators.reorderQueuedMessage, {
          args: {
            conversationId,
            id: thirdId,
            position: "a1V",
            beforeId: firstId,
            afterId: secondId,
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const moved = yield* db.memberAgentConversationQueuedMessage
          .findFirst({ where: { id: thirdId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(moved.position).toBe("a1V");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "recomputes an out-of-bounds reorder key between the neighbours",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { conversationId } = yield* seedQueueConversation({ active: true });
        const firstId = yield* enqueue(conversationId, "a1");
        const secondId = yield* enqueue(conversationId, "a2");
        const thirdId = yield* enqueue(conversationId, "a3");

        yield* runMutator(aiQueueClientMutators.reorderQueuedMessage, {
          args: {
            conversationId,
            id: thirdId,
            position: "a9",
            beforeId: firstId,
            afterId: secondId,
          },
          ctx: brunoContext,
        });

        const moved = yield* db.memberAgentConversationQueuedMessage
          .findFirst({ where: { id: thirdId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(moved.position > "a1").toBe(true);
        expect(moved.position < "a2").toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "steers an active run by landing the message in the transcript and a pending steer row",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { conversationId } = yield* seedQueueConversation({ active: true });
        const queueRowId = createId();
        const messageId = createId();
        const args = startGenerationArgs(conversationId);

        const result = yield* runMutator(aiQueueClientMutators.steerGeneration, {
          args: {
            ...args,
            userMessage: { id: messageId, content: doc("steer this way") },
            queueRowId,
          },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const message = yield* db.memberAgentConversationUserMessage
          .findFirst({ where: { id: messageId } })
          .pipe(Effect.andThen(Option.fromNullable));
        const event = yield* db.memberAgentConversationEvent.findFirst({
          where: { userMessageId: messageId },
        });
        const steerRow = yield* db.memberAgentConversationQueuedMessage
          .findFirst({ where: { id: queueRowId } })
          .pipe(Effect.andThen(Option.fromNullable));
        const conversation = yield* db.memberAgentConversation
          .findFirst({ where: { id: conversationId } })
          .pipe(Effect.andThen(Option.fromNullable));
        const state = yield* readState(conversationId);

        expect(message.authorId).toBe(FABIA_MEMBER_ID);
        expect(event).not.toBe(null);
        expect(steerRow.kind).toBe("Steer");
        expect(steerRow.status).toBe("Pending");
        expect(steerRow.eventId).toBe(event?.id ?? null);
        expect(conversation.hasMultipleParticipants).toBe(true);
        expect(conversation.lastMessageAt).toStrictEqual(SEEDED_LAST_MESSAGE_AT);
        expect(state.generationRequestedAt).toBe(null);
        expect(state.eventCount).toBe(1);
        expect(state.messageCount).toBe(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "falls back to a fresh generation when steering an idle conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { conversationId } = yield* seedQueueConversation();
        const queueRowId = createId();
        const messageId = createId();
        const args = startGenerationArgs(conversationId);

        const result = yield* runMutator(aiQueueClientMutators.steerGeneration, {
          args: {
            ...args,
            userMessage: { id: messageId, content: doc("too late to steer") },
            queueRowId,
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const steerRow = yield* db.memberAgentConversationQueuedMessage.findFirst({
          where: { id: queueRowId },
        });
        const state = yield* readState(conversationId);
        const placeholder = yield* db.memberAgentConversationAssistantMessage.findFirst({
          where: { id: args.assistantMessageId },
        });

        expect(steerRow).toBe(null);
        expect(state.generationRequestedAt).not.toBe(null);
        expect(state.generationRequestedById).toBe(BRUNO_MEMBER_ID);
        expect(placeholder).not.toBe(null);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "converts a queued row into a steer when sent now during an active run",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { conversationId } = yield* seedQueueConversation({ active: true });
        const rowId = yield* enqueue(conversationId, "a1", fabiaContext);
        const userMessageId = createId();
        const args = startGenerationArgs(conversationId);
        const attachmentId = yield* seedQueuedAttachment(rowId, userMessageId);

        const result = yield* runMutator(aiQueueClientMutators.sendQueuedMessageNow, {
          args: { ...args, queuedMessageId: rowId, userMessageId },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const row = yield* db.memberAgentConversationQueuedMessage
          .findFirst({ where: { id: rowId } })
          .pipe(Effect.andThen(Option.fromNullable));
        const message = yield* db.memberAgentConversationUserMessage
          .findFirst({ where: { id: userMessageId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(row.kind).toBe("Steer");
        expect(row.status).toBe("Pending");
        expect(message.authorId).toBe(FABIA_MEMBER_ID);
        expect(
          yield* db.memberAgentConversationAttachment.findMany({
            where: { userMessageId },
            select: { id: true, fileUploadId: true, position: true },
          }),
        ).toStrictEqual([{ id: attachmentId, fileUploadId: attachmentId, position: 0 }]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "fires a queued row as the next turn when the conversation is idle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { conversationId } = yield* seedQueueConversation({ active: true });
        const rowId = yield* enqueue(conversationId, "a1", fabiaContext);

        yield* db.memberAgentConversationState.update({
          where: { id: conversationId },
          data: { ongoingStreamId: null, queuePausedAt: new Date() },
        });

        const userMessageId = createId();
        const args = startGenerationArgs(conversationId);
        const attachmentId = yield* seedQueuedAttachment(rowId, userMessageId);

        const result = yield* runMutator(aiQueueClientMutators.sendQueuedMessageNow, {
          args: { ...args, queuedMessageId: rowId, userMessageId },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const row = yield* db.memberAgentConversationQueuedMessage
          .findFirst({ where: { id: rowId } })
          .pipe(Effect.andThen(Option.fromNullable));
        const message = yield* db.memberAgentConversationUserMessage
          .findFirst({ where: { id: userMessageId } })
          .pipe(Effect.andThen(Option.fromNullable));
        const conversation = yield* db.memberAgentConversation
          .findFirst({ where: { id: conversationId } })
          .pipe(Effect.andThen(Option.fromNullable));
        const state = yield* readState(conversationId);

        expect(row.status).toBe("Consumed");
        expect(message.authorId).toBe(FABIA_MEMBER_ID);
        expect(state.generationRequestedById).toBe(BRUNO_MEMBER_ID);
        expect(state.queuePausedAt).toBe(null);
        expect(state.eventCount).toBe(2);
        expect(state.messageCount).toBe(2);
        expect(conversation.hasMultipleParticipants).toBe(true);
        expect(conversation.lastMessageAt).toStrictEqual(SEEDED_LAST_MESSAGE_AT);

        const placeholder = yield* db.memberAgentConversationAssistantMessage.findUniqueOrThrow({
          where: { id: args.assistantMessageId },
          include: { segments: { orderBy: { anchor: "asc" }, include: { event: true } } },
        });

        expect(placeholder.message).toStrictEqual({
          id: args.assistantMessageId,
          role: "assistant",
          parts: [],
          metadata: { timing: { startedAt: args.startedAt, steps: [] } },
        });
        expect(placeholder.schemaVersion).toBe(2);
        expect(
          placeholder.segments.map(({ id, kind, event }) => ({
            id,
            kind,
            parentId: event?.parentId,
          })),
        ).toStrictEqual(
          [
            { anchor: 0, kind: "chain" },
            { anchor: TRANSCRIPT_FOOTER_ANCHOR, kind: "footer" },
          ].map(({ anchor, kind }) => ({
            id: transcriptChildId({
              parentId: args.assistantEventId,
              messageId: args.assistantMessageId,
              anchor,
            }),
            kind,
            parentId: args.assistantEventId,
          })),
        );
        expect(
          yield* db.memberAgentConversationAttachment.findMany({
            where: { userMessageId },
            select: { id: true, fileUploadId: true, position: true },
          }),
        ).toStrictEqual([{ id: attachmentId, fileUploadId: attachmentId, position: 0 }]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
  it.effect(
    "persists attachment ids on the queued row",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { conversationId } = yield* seedQueueConversation({ active: true });
        const rowId = createId();
        const attachmentIds = [createId(), createId()];

        yield* runMutator(aiQueueClientMutators.enqueueMessage, {
          args: {
            conversationId,
            id: rowId,
            content: doc("queued with attachments"),
            position: "a1",
            attachmentIds,
          },
          ctx: brunoContext,
        });

        const row = yield* db.memberAgentConversationQueuedMessage
          .findFirst({ where: { id: rowId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(row.attachmentIds).toStrictEqual(attachmentIds);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "stages uncopied attachment relations in the optimistic steer transaction",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { conversationId } = yield* seedQueueConversation({ active: true });
        const messageId = createId();
        const attachmentId = createId();
        const objectUrl = `unfinished/${REINTERSECT_ORG_ID}/${conversationId}/${messageId}/${attachmentId}.png`;

        yield* db.fileUpload.create({
          data: {
            id: attachmentId,
            fileName: "attachment.png",
            mimeType: "image/png",
            fileSize: 1,
            memberId: BRUNO_MEMBER_ID,
            locationId: messageId,
            bucket: "attachments",
            objectUrl,
            status: "Uploaded",
            agentAttachmentSource: "Drop",
          },
        });

        yield* runMutator(aiQueueClientMutators.steerGeneration, {
          args: {
            ...startGenerationArgs(conversationId),
            userMessage: { id: messageId, content: doc("steer with an image") },
            attachmentIds: [attachmentId],
            queueRowId: createId(),
          },
          ctx: brunoContext,
        });

        const relations = yield* db.memberAgentConversationAttachment.findMany({
          where: { userMessageId: messageId },
          include: { fileUpload: true },
        });
        const steerRow = yield* db.memberAgentConversationQueuedMessage
          .findFirst({ where: { conversationId, kind: "Steer" } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(relations).toHaveLength(1);
        expect(relations[0]).toMatchObject({
          id: attachmentId,
          fileUploadId: attachmentId,
          position: 0,
          fileUpload: { objectUrl },
        });
        expect(steerRow.attachmentIds).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "clears the pause latch for the conversation owner",
    Effect.fn(
      function* () {
        const { conversationId } = yield* seedQueueConversation();
        yield* pauseQueue(conversationId);

        const result = yield* runMutator(aiQueueClientMutators.resumeQueue, {
          args: { conversationId },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const state = yield* readState(conversationId);

        expect(state.queuePausedAt).toBe(null);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "resumes a queue paused before the conversation had a state row",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const conversationId = createId();

        yield* db.memberAgentConversation.create({
          data: {
            id: conversationId,
            memberId: BRUNO_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            title: "Legacy queue",
            legacyEventCount: 4,
            legacyMessageCount: 4,
            legacyQueuePausedAt: new Date(),
          },
        });

        const result = yield* runMutator(aiQueueClientMutators.resumeQueue, {
          args: { conversationId },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: conversationId },
          include: { state: true },
        });

        expect(conversation.state).toMatchObject({
          queuePausedAt: null,
          eventCount: 4,
          messageCount: 4,
        });
        expect(conversation.legacyQueuePausedAt).toBe(null);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a writable grantee resume a paused queue",
    Effect.fn(
      function* () {
        const { conversationId } = yield* seedQueueConversation();
        yield* pauseQueue(conversationId);

        const result = yield* runMutator(aiQueueClientMutators.resumeQueue, {
          args: { conversationId },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const state = yield* readState(conversationId);

        expect(state.queuePausedAt).toBe(null);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps the queue paused for a member without a grant",
    Effect.fn(
      function* () {
        const { conversationId } = yield* seedQueueConversation();
        yield* pauseQueue(conversationId);

        const result = yield* runMutator(aiQueueClientMutators.resumeQueue, {
          args: { conversationId },
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "You don't have access to this conversation." }),
          ),
        );

        const state = yield* readState(conversationId);

        expect(state.queuePausedAt).not.toBe(null);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "resumes a running queue as a no-op",
    Effect.fn(
      function* () {
        const { conversationId } = yield* seedQueueConversation({ active: true });

        const result = yield* runMutator(aiQueueClientMutators.resumeQueue, {
          args: { conversationId },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const state = yield* readState(conversationId);

        expect(state.queuePausedAt).toBe(null);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "steers an active Codex run from the composer and from the queue",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { conversationId } = yield* seedQueueConversation({
          active: true,
          conversationType: "codex",
        });
        const queueRowId = createId();
        const rowId = yield* enqueue(conversationId, "a1");

        const steer = yield* runMutator(aiQueueClientMutators.steerGeneration, {
          args: {
            ...startGenerationArgs(conversationId),
            userMessage: { id: createId(), content: doc("steer the harness") },
            queueRowId,
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);
        const sendNow = yield* runMutator(aiQueueClientMutators.sendQueuedMessageNow, {
          args: {
            ...startGenerationArgs(conversationId),
            queuedMessageId: rowId,
            userMessageId: createId(),
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(steer).toStrictEqual(Exit.succeed(undefined));
        expect(sendNow).toStrictEqual(Exit.succeed(undefined));

        const rows = yield* db.memberAgentConversationQueuedMessage.findMany({
          where: { id: { in: [queueRowId, rowId] } },
          select: { kind: true },
        });

        expect(rows).toStrictEqual([{ kind: "Steer" }, { kind: "Steer" }]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "forwards the requested agent when steering falls back to a fresh turn",
    Effect.fn(
      function* () {
        const { conversationId } = yield* seedQueueConversation({ conversationType: "claudeCode" });

        const failure = yield* runMutator(aiQueueClientMutators.steerGeneration, {
          args: {
            ...startGenerationArgs(conversationId),
            conversationType: "codex",
            userMessage: { id: createId(), content: doc("switch agents") },
            queueRowId: createId(),
          },
          ctx: brunoContext,
        }).pipe(Effect.flip);

        expect(failure).toMatchObject(
          notAllowed("This conversation is locked to claudeCode and cannot switch to codex."),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "fires a queued row on an idle harness conversation only with a model its agent runs",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { conversationId } = yield* seedQueueConversation({ conversationType: "claudeCode" });
        const rowId = yield* enqueue(conversationId, "a1");

        const refused = yield* runMutator(aiQueueClientMutators.sendQueuedMessageNow, {
          args: {
            ...startGenerationArgs(conversationId),
            queuedMessageId: rowId,
            userMessageId: createId(),
          },
          ctx: brunoContext,
        }).pipe(Effect.flip);

        expect(refused).toMatchObject(
          notAllowed("A claudeCode conversation cannot run OpenAICodex models."),
        );
        expect(
          (yield* db.memberAgentConversationQueuedMessage.findUniqueOrThrow({
            where: { id: rowId },
          })).status,
        ).toBe("Pending");

        const fired = yield* runMutator(aiQueueClientMutators.sendQueuedMessageNow, {
          args: {
            ...startGenerationArgs(conversationId),
            modelProvider: "AnthropicClaudeCode",
            modelId: "claude-opus-4",
            queuedMessageId: rowId,
            userMessageId: createId(),
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(fired).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: conversationId },
        });

        expect(conversation.conversationType).toBe("claudeCode");
        expect(conversation.modelProvider).toBe("AnthropicClaudeCode");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
