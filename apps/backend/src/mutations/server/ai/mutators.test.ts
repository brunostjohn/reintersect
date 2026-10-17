import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  TRANSCRIPT_FOOTER_ANCHOR,
  type TranscriptPart,
  transcriptChildId,
  transcriptChildSortPath,
  transcriptRows,
} from "@reintersect/database/agentTranscript";
import { toPrismaSegmentCreate } from "@reintersect/database/agentTranscript/prisma";
import { updateConversationState } from "@reintersect/database/turnState";
import { createUlid } from "@reintersect/database/ulid";
import { GenericS3ErrorCause, S3Error } from "@reintersect/effect/errors";
import { CurrentProduct } from "@reintersect/effect/product";
import {
  RedisClientService,
  RedisKeyValueStoreLayer,
  S3Service,
} from "@reintersect/effect/services";
import {
  makeUserModelCredentialsTestLayer,
  PosthogTest,
  RedisTestLayer,
} from "@reintersect/effect/test";
import { SYSTEM_METADATA_OPEN_TAG, SYSTEM_METADATA_SENTINEL } from "@reintersect/effect/utils";
import {
  GenerationInProgressException,
  NotAllowedException,
} from "@reintersect/zero/effect/errors";
import { MAX_MESSAGE_ATTACHMENT_BYTES, nextQueuePosition } from "@reintersect/zero/mutations";
import { type Context, Effect, Exit, Layer, Option } from "effect";
import {
  createAllDbsLayer,
  createServerTestLayer,
  expectParseError,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { aiServerMutators } from "#mutations/server/ai/index";

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const MODELS_CACHE_KEY = `models::${BRUNO_USER_ID}`;

const withDisconnectDeps = Effect.provide(
  Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    RedisKeyValueStoreLayer.pipe(Layer.provide(RedisTestLayer)),
  ),
);

const seedConversation = Effect.fn("test.seedConversation")(function* (
  memberId: string = BRUNO_MEMBER_ID,
) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id,
      memberId,
      organizationId: REINTERSECT_ORG_ID,
      title: "New Chat",
      state: { create: {} },
    },
  });

  return id;
});

const startGenerationArgs = (conversationId: string) => ({
  conversationId,
  streamId: createId(),
  eventId: createUlid(Date.now()),
  assistantMessageId: createId(),
  assistantEventId: createUlid(Date.now() + 1),
  startedAt: Date.now() + 2500,
  modelProvider: "OpenAICodex" as const,
  modelId: "gpt-5.5",
  userMessage: { id: createId(), content: validParagraphContent },
});

const seedAttachmentFiles = Effect.fn("test.seedAttachmentFiles")(function* (
  conversationId: string,
  userMessageId: string,
  count: number,
  overrides: { memberId?: string; unfinished?: boolean } = {},
) {
  const db = yield* PrismaService;
  const ids = Array.from({ length: count }, () => createId());

  yield* Effect.forEach(
    ids,
    (id, position) =>
      db.fileUpload.create({
        data: {
          id,
          fileName: `steered-${position}.png`,
          mimeType: "image/png",
          fileSize: position + 1,
          memberId: overrides.memberId ?? BRUNO_MEMBER_ID,
          uploadLocation: null,
          locationId: userMessageId,
          bucket: "agent-attachments-test",
          objectUrl: `${overrides.unfinished === true ? "unfinished/" : ""}${REINTERSECT_ORG_ID}/${conversationId}/${userMessageId}/${id}-steered-${position}.png`,
          status: "Uploaded",
          agentAttachmentSource: "Picker",
        },
      }),
    { discard: true },
  );

  return ids;
});

interface AttachmentS3State {
  readonly copied: Array<{ sourceKey: string; destinationKey: string }>;
  readonly deleted: string[];
  readonly failCopy?: boolean;
}

const attachmentS3Layer = (state: AttachmentS3State) =>
  Layer.succeed(S3Service, {
    agentAttachmentsBucket: "agent-attachments-test",
    copyAgentAttachment: (copy: { sourceKey: string; destinationKey: string }) =>
      state.failCopy === true
        ? Effect.fail(
            new S3Error({
              cause: new GenericS3ErrorCause({
                originalError: Option.none(),
                message: "sensitive provider failure",
                method: "copyAgentAttachment",
              }),
            }),
          )
        : Effect.sync(() => {
            state.copied.push(copy);
          }),
    headAgentAttachment: (key: string) =>
      Effect.succeed({
        contentLength: Number(/steered-(\d+)\.png$/u.exec(key)?.[1] ?? "0") + 1,
        contentType: "image/png",
        etag: "test-etag",
      }),
    deleteAgentAttachment: (key: string) =>
      Effect.sync(() => {
        state.deleted.push(key);
      }),
  } as unknown as Context.Tag.Service<typeof S3Service>);

const markConversationStreaming = Effect.fn("test.markConversationStreaming")(function* (
  conversationId: string,
) {
  yield* updateConversationState({ conversationId, data: { ongoingStreamId: createId() } });
});

const steerGenerationArgs = (
  conversationId: string,
  userMessageId: string,
  attachmentIds: readonly string[],
) => ({
  ...startGenerationArgs(conversationId),
  userMessage: { id: userMessageId, content: validParagraphContent },
  attachmentIds,
  queueRowId: createId(),
});

interface EnqueueMessageArgsOptions {
  readonly conversationId: string;
  readonly id: string;
  readonly attachmentIds: readonly string[];
}

const emptyDoc = { type: "doc", content: [] };

const enqueueMessageArgs = ({ conversationId, id, attachmentIds }: EnqueueMessageArgsOptions) => ({
  conversationId,
  id,
  content: validParagraphContent,
  position: nextQueuePosition(null),
  participantId: createId(),
  attachmentIds,
});

const notFinalized = new NotAllowedException({
  message: "One or more attachments are not finalized for this message.",
});

const sentinelParagraph = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text: SYSTEM_METADATA_OPEN_TAG }],
    },
  ],
};

const sentinelMention = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "cc " },
        {
          type: "mention",
          attrs: { id: FABIA_MEMBER_ID, label: `Fabia${SYSTEM_METADATA_SENTINEL}` },
        },
      ],
    },
  ],
};

describe("[zero.server] ai.createConversation", () => {
  it.effect(
    "inserts the conversation for the caller's workspace and stays idempotent",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();
        const args = { id, modelProvider: "OpenAICodex" as const, modelId: "gpt-5.5" };

        const first = yield* runMutator(aiServerMutators.createConversation, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);
        const second = yield* runMutator(aiServerMutators.createConversation, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(first).toStrictEqual(Exit.succeed(undefined));
        expect(second).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id },
        });

        expect(conversation.memberId).toBe(BRUNO_MEMBER_ID);
        expect(conversation.organizationId).toBe(REINTERSECT_ORG_ID);
        expect(conversation.conversationType).toBe("reintersect");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to create over a conversation owned by another member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = yield* seedConversation(FABIA_MEMBER_ID);

        const result = yield* runMutator(aiServerMutators.createConversation, {
          args: { id, modelProvider: "OpenAICodex" as const, modelId: "gpt-5.5" },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "This conversation belongs to another member." }),
          ),
        );

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({ where: { id } });

        expect(conversation.memberId).toBe(FABIA_MEMBER_ID);
        expect(conversation.title).toBe("New Chat");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );
});

describe("[zero.server] ai.startGeneration", () => {
  it.effect(
    "rejects user content carrying the system metadata sentinel",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation();

        const inText = yield* runMutator(aiServerMutators.startGeneration, {
          args: {
            ...startGenerationArgs(conversationId),
            userMessage: { id: createId(), content: sentinelParagraph },
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);
        const inMention = yield* runMutator(aiServerMutators.startGeneration, {
          args: {
            ...startGenerationArgs(conversationId),
            userMessage: { id: createId(), content: sentinelMention },
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expectParseError(inText, "Content contains a reserved system character");
        expectParseError(inMention, "Content contains a reserved system character");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a conversation owned by another member without shadowing it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation(FABIA_MEMBER_ID);
        const args = startGenerationArgs(conversationId);

        const result = yield* runMutator(aiServerMutators.startGeneration, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "This conversation belongs to another member." }),
          ),
        );

        const message = yield* db.memberAgentConversationUserMessage.findFirst({
          where: { id: args.userMessage.id },
        });
        const events = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId },
        });
        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: conversationId },
          include: { state: true },
        });

        expect(message).toBeNull();
        expect(events).toHaveLength(0);
        expect(conversation.memberId).toBe(FABIA_MEMBER_ID);
        expect(conversation.state?.generationRequestedAt).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "creates the conversation, stages the turn, locks the mutex, and schedules the job",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;
        const bgJobs = yield* BackgroundJobsTest;

        const conversationId = createId();
        const args = startGenerationArgs(conversationId);

        const result = yield* runMutator(aiServerMutators.startGeneration, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: conversationId },
          include: { state: true },
        });

        expect(conversation.memberId).toBe(BRUNO_MEMBER_ID);
        expect(conversation.state).toMatchObject({
          generationRequestedById: BRUNO_MEMBER_ID,
          ongoingStreamId: null,
          hasError: false,
          eventCount: 2,
          messageCount: 2,
        });
        expect(conversation.state?.generationRequestedAt).not.toBeNull();

        const events = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId, parentId: null },
          orderBy: { sortPath: "asc" },
          include: {
            assistantMessage: { include: { segments: { orderBy: { anchor: "asc" } } } },
            children: { orderBy: { sortPath: "asc" } },
          },
        });

        expect(events.map(({ id }) => id)).toStrictEqual([args.eventId, args.assistantEventId]);
        expect(events[1]?.assistantMessage?.message).toStrictEqual({
          id: args.assistantMessageId,
          role: "assistant",
          parts: [],
          metadata: { timing: { startedAt: args.startedAt, steps: [] } },
        });
        expect(events[1]?.assistantMessage).toMatchObject({
          schemaVersion: 2,
          persistedSteps: 0,
          persistedParts: 0,
        });

        const pendingIds = [0, TRANSCRIPT_FOOTER_ANCHOR].map((anchor) =>
          transcriptChildId({
            parentId: args.assistantEventId,
            messageId: args.assistantMessageId,
            anchor,
          }),
        );

        expect(
          events[1]?.assistantMessage?.segments.map(({ id, kind, complete, summary }) => ({
            id,
            kind,
            complete,
            startedAt: summary?.startedAt,
          })),
        ).toStrictEqual([
          { id: pendingIds[0], kind: "chain", complete: false, startedAt: args.startedAt },
          { id: pendingIds[1], kind: "footer", complete: true, startedAt: undefined },
        ]);
        expect(
          events[1]?.children.map(({ id, assistantSegmentId }) => ({ id, assistantSegmentId })),
        ).toStrictEqual(pendingIds.map((id) => ({ id, assistantSegmentId: id })));

        const jobs = yield* bgJobs.getScheduledJobs;
        const generationJobs = jobs.filter((job) => job.jobId === "run-generation");

        expect(generationJobs).toHaveLength(1);
        expect(generationJobs[0]?.idempotencyKey).toBe(args.streamId);
        expect(generationJobs[0]?.payload).toMatchObject({
          chatId: conversationId,
          conversationType: "reintersect",
          streamId: args.streamId,
          eventId: args.eventId,
          assistantMessageId: args.assistantMessageId,
          assistantEventId: args.assistantEventId,
          memberId: BRUNO_MEMBER_ID,
        });

        const { unlockId } = (generationJobs[0]?.payload ?? {}) as { unlockId: string };

        expect(unlockId).toBeTruthy();
        expect(yield* redis.synchronizedMutex(conversationId).isLocked).toBe(true);

        yield* redis.synchronizedMutex(conversationId, { unlockId }).unlock;
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "writes the authored message and clamps both events past the newest one",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation();
        const now = Date.now();
        const seededMessageId = createId();
        const seededEventId = createUlid(now + 60_000);

        yield* db.memberAgentConversationUserMessage.create({
          data: {
            id: seededMessageId,
            conversationId,
            authorId: BRUNO_MEMBER_ID,
            content: validParagraphContent,
          },
        });
        yield* db.memberAgentConversationEvent.create({
          data: {
            id: seededEventId,
            conversationId,
            sortPath: seededEventId,
            userMessageId: seededMessageId,
          },
        });

        const args = {
          ...startGenerationArgs(conversationId),
          eventId: createUlid(now),
          assistantEventId: createUlid(now + 1),
        };

        const result = yield* runMutator(aiServerMutators.startGeneration, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const message = yield* db.memberAgentConversationUserMessage.findUniqueOrThrow({
          where: { id: args.userMessage.id },
        });

        expect(message.conversationId).toBe(conversationId);
        expect(message.authorId).toBe(BRUNO_MEMBER_ID);
        expect(message.schemaVersion).toBe(1);

        const userEvent = yield* db.memberAgentConversationEvent.findUniqueOrThrow({
          where: { id: args.eventId },
        });
        const assistantEvent = yield* db.memberAgentConversationEvent.findUniqueOrThrow({
          where: { id: args.assistantEventId },
        });

        expect(userEvent.sortPath > seededEventId).toBe(true);
        expect(userEvent.sortPath).not.toBe(args.eventId);
        expect(assistantEvent.sortPath > userEvent.sortPath).toBe(true);
        expect(assistantEvent.sortPath).not.toBe(args.assistantEventId);

        const children = yield* db.memberAgentConversationEvent.findMany({
          where: { parentId: args.assistantEventId },
          orderBy: { sortPath: "asc" },
          select: { id: true, sortPath: true },
        });

        expect(children).toStrictEqual(
          [0, TRANSCRIPT_FOOTER_ANCHOR].map((anchor) => ({
            id: transcriptChildId({
              parentId: args.assistantEventId,
              messageId: args.assistantMessageId,
              anchor,
            }),
            sortPath: transcriptChildSortPath({
              parentSortPath: assistantEvent.sortPath,
              messageId: args.assistantMessageId,
              anchor,
            }),
          })),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a user message that belongs to another conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const homeConversationId = yield* seedConversation();
        const otherConversationId = yield* seedConversation();
        const messageId = createId();
        const homeEventId = createUlid(Date.now());

        yield* db.memberAgentConversationUserMessage.create({
          data: {
            id: messageId,
            conversationId: homeConversationId,
            authorId: BRUNO_MEMBER_ID,
            content: validParagraphContent,
          },
        });
        yield* db.memberAgentConversationEvent.create({
          data: {
            id: homeEventId,
            conversationId: homeConversationId,
            sortPath: homeEventId,
            userMessageId: messageId,
          },
        });

        const args = {
          ...startGenerationArgs(otherConversationId),
          userMessage: { id: messageId, content: validParagraphContent },
        };

        const result = yield* runMutator(aiServerMutators.startGeneration, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "This message belongs to another conversation." }),
          ),
        );

        const otherEvents = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId: otherConversationId },
        });

        expect(otherEvents).toHaveLength(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a fresh generation that reuses an existing user message id",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const conversationId = yield* seedConversation();
        const messageId = createId();
        const baseArgs = startGenerationArgs(conversationId);
        const s3State: AttachmentS3State = { copied: [], deleted: [] };
        const attachmentIds = yield* seedAttachmentFiles(conversationId, messageId, 1, {
          unfinished: true,
        });

        yield* db.memberAgentConversationUserMessage.create({
          data: {
            id: messageId,
            conversationId,
            authorId: FABIA_MEMBER_ID,
            content: validParagraphContent,
          },
        });

        const result = yield* runMutator(aiServerMutators.startGeneration, {
          args: {
            ...baseArgs,
            userMessage: { ...baseArgs.userMessage, id: messageId },
            attachmentIds,
          },
          ctx: brunoContext,
        }).pipe(Effect.provide(attachmentS3Layer(s3State)), Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "This message has already been sent." })),
        );
        expect(s3State.copied).toEqual([]);
        expect(yield* bgJobs.getScheduledJobs).toEqual([]);
        expect(
          yield* db.memberAgentConversationAttachment.findMany({
            where: { userMessageId: messageId },
          }),
        ).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses to re-parent another conversation's assistant message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const victimConversationId = yield* seedConversation(FABIA_MEMBER_ID);
        const victimMessageId = createId();
        const victimMessage = { id: victimMessageId, role: "assistant" as const, parts: [] };

        yield* db.memberAgentConversationAssistantMessage.create({
          data: {
            id: victimMessageId,
            conversationId: victimConversationId,
            message: victimMessage,
          },
        });

        const args = {
          ...startGenerationArgs(createId()),
          assistantMessageId: victimMessageId,
        };

        const result = yield* runMutator(aiServerMutators.startGeneration, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "This message belongs to another conversation." }),
          ),
        );

        const untouched = yield* db.memberAgentConversationAssistantMessage.findUniqueOrThrow({
          where: { id: victimMessageId },
        });

        expect(untouched.conversationId).toBe(victimConversationId);
        expect(untouched.message).toStrictEqual(victimMessage);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "keeps an unfinished source retryable when a later generation check rolls back",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const victimConversationId = yield* seedConversation(FABIA_MEMBER_ID);
        const victimMessageId = createId();
        const conversationId = createId();
        const baseArgs = startGenerationArgs(conversationId);
        const s3State: AttachmentS3State = { copied: [], deleted: [] };
        const attachmentIds = yield* seedAttachmentFiles(
          conversationId,
          baseArgs.userMessage.id,
          1,
          { unfinished: true },
        );

        yield* db.memberAgentConversationAssistantMessage.create({
          data: {
            id: victimMessageId,
            conversationId: victimConversationId,
            message: { id: victimMessageId, role: "assistant", parts: [] },
          },
        });

        const result = yield* runMutator(aiServerMutators.startGeneration, {
          args: { ...baseArgs, assistantMessageId: victimMessageId, attachmentIds },
          ctx: brunoContext,
        }).pipe(Effect.provide(attachmentS3Layer(s3State)), Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "This message belongs to another conversation." }),
          ),
        );

        const file = yield* db.fileUpload.findUniqueOrThrow({
          where: { id: attachmentIds[0] },
        });

        expect(file.objectUrl.startsWith("unfinished/")).toBe(true);
        expect(s3State.copied).toHaveLength(1);
        expect(s3State.deleted).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses to re-parent another conversation's assistant event",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const victimConversationId = yield* seedConversation(FABIA_MEMBER_ID);
        const victimMessageId = createId();
        const victimEventId = createUlid(Date.now());

        yield* db.memberAgentConversationAssistantMessage.create({
          data: {
            id: victimMessageId,
            conversationId: victimConversationId,
            message: { id: victimMessageId, role: "assistant", parts: [] },
          },
        });
        yield* db.memberAgentConversationEvent.create({
          data: {
            id: victimEventId,
            conversationId: victimConversationId,
            sortPath: victimEventId,
            assistantMessageId: victimMessageId,
          },
        });

        const args = {
          ...startGenerationArgs(createId()),
          assistantEventId: victimEventId,
        };

        const result = yield* runMutator(aiServerMutators.startGeneration, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "This event belongs to another conversation." }),
          ),
        );

        const untouched = yield* db.memberAgentConversationEvent.findUniqueOrThrow({
          where: { id: victimEventId },
        });

        expect(untouched.conversationId).toBe(victimConversationId);
        expect(untouched.assistantMessageId).toBe(victimMessageId);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a send while a generation is already pending and schedules nothing",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;

        const conversationId = yield* seedConversation();

        yield* updateConversationState({
          conversationId,
          data: { generationRequestedAt: new Date() },
        });

        const result = yield* runMutator(aiServerMutators.startGeneration, {
          args: startGenerationArgs(conversationId),
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new GenerationInProgressException({
              message: "A generation is already running for this conversation.",
            }),
          ),
        );

        const jobs = yield* bgJobs.getScheduledJobs;

        expect(jobs.filter((job) => job.jobId === "run-generation")).toHaveLength(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "waits for the conversation lock when the previous run is still settling",
    Effect.fn(
      function* () {
        const redis = yield* RedisClientService;
        const bgJobs = yield* BackgroundJobsTest;

        const conversationId = yield* seedConversation();
        const mutex = redis.synchronizedMutex(conversationId);

        yield* mutex.unsafeLock;
        yield* Effect.sleep("600 millis").pipe(Effect.andThen(mutex.unlock), Effect.fork);

        const result = yield* runMutator(aiServerMutators.startGeneration, {
          args: startGenerationArgs(conversationId),
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.void);

        const jobs = yield* bgJobs.getScheduledJobs;
        const generationJobs = jobs.filter((job) => job.jobId === "run-generation");

        expect(generationJobs).toHaveLength(1);

        const { unlockId } = (generationJobs[0]?.payload ?? {}) as { unlockId: string };
        yield* redis.synchronizedMutex(conversationId, { unlockId }).unlock;
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "replays idempotently without a second job or double-counted rows",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;
        const bgJobs = yield* BackgroundJobsTest;

        const conversationId = createId();
        const baseArgs = startGenerationArgs(conversationId);
        const s3State: AttachmentS3State = { copied: [], deleted: [] };
        const attachmentIds = yield* seedAttachmentFiles(
          conversationId,
          baseArgs.userMessage.id,
          1,
          { unfinished: true },
        );
        const args = { ...baseArgs, attachmentIds };

        yield* runMutator(aiServerMutators.startGeneration, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.provide(attachmentS3Layer(s3State)));

        const replay = yield* runMutator(aiServerMutators.startGeneration, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.provide(attachmentS3Layer(s3State)), Effect.exit);

        expect(replay).toStrictEqual(Exit.succeed(undefined));

        const jobs = yield* bgJobs.getScheduledJobs;

        expect(jobs.filter((job) => job.jobId === "run-generation")).toHaveLength(1);

        const state = yield* db.memberAgentConversationState.findUniqueOrThrow({
          where: { id: conversationId },
        });

        expect(state.eventCount).toBe(2);
        expect(state.messageCount).toBe(2);

        const events = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId, parentId: null },
          orderBy: { sortPath: "asc" },
        });
        const userMessages = yield* db.memberAgentConversationUserMessage.findMany({
          where: { conversationId },
        });
        const assistantMessages = yield* db.memberAgentConversationAssistantMessage.findMany({
          where: { conversationId },
        });
        const participants = yield* db.memberAgentConversationParticipant.findMany({
          where: { conversationId },
        });
        const attachments = yield* db.memberAgentConversationAttachment.findMany({
          where: { userMessageId: args.userMessage.id },
        });
        const promoted = yield* db.fileUpload.findUniqueOrThrow({
          where: { id: attachmentIds[0] },
        });

        expect(events.map(({ id }) => id)).toStrictEqual([args.eventId, args.assistantEventId]);
        expect(userMessages.map(({ id }) => id)).toStrictEqual([args.userMessage.id]);
        expect(assistantMessages.map(({ id }) => id)).toStrictEqual([args.assistantMessageId]);
        expect(participants).toHaveLength(1);
        expect(attachments.map(({ fileUploadId }) => fileUploadId)).toStrictEqual(attachmentIds);
        expect(promoted.objectUrl.startsWith("unfinished/")).toBe(false);
        expect(s3State.copied).toHaveLength(1);
        expect(s3State.deleted).toHaveLength(1);

        const { unlockId } = (jobs.find((job) => job.jobId === "run-generation")?.payload ??
          {}) as { unlockId: string };

        yield* redis.synchronizedMutex(conversationId, { unlockId }).unlock;
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "raises only the share-created rows whose member has already replied",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const conversationId = createId();
        const sharedAt = new Date("2026-01-01T00:00:00.000Z");

        yield* db.memberAgentConversation.create({
          data: {
            id: conversationId,
            memberId: BRUNO_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            title: "New Chat",
          },
        });
        yield* db.memberAgentConversationParticipant.create({
          data: {
            id: createId(),
            conversationId,
            memberId: BRUNO_MEMBER_ID,
            lastParticipatedAt: sharedAt,
          },
        });
        yield* db.sharedMemberToMemberAgentConversation.createMany({
          data: [
            {
              id: createId(),
              conversationId,
              memberId: FABIA_MEMBER_ID,
              permission: "readWrite",
              grantedById: BRUNO_MEMBER_ID,
            },
            {
              id: createId(),
              conversationId,
              memberId: AUSTIN_MEMBER_ID,
              permission: "readWrite",
              grantedById: BRUNO_MEMBER_ID,
            },
          ],
        });
        yield* db.memberAgentConversationParticipant.createMany({
          data: [
            {
              id: createId(),
              conversationId,
              memberId: FABIA_MEMBER_ID,
              lastParticipatedAt: sharedAt,
              sharedAt,
              sharedReplyAt: sharedAt,
            },
            {
              id: createId(),
              conversationId,
              memberId: AUSTIN_MEMBER_ID,
              lastParticipatedAt: sharedAt,
              sharedAt,
            },
          ],
        });

        yield* runMutator(aiServerMutators.startGeneration, {
          args: startGenerationArgs(conversationId),
          ctx: brunoContext,
        });

        const replied = yield* db.memberAgentConversationParticipant.findFirstOrThrow({
          where: { conversationId, memberId: FABIA_MEMBER_ID },
        });
        const silent = yield* db.memberAgentConversationParticipant.findFirstOrThrow({
          where: { conversationId, memberId: AUSTIN_MEMBER_ID },
        });
        const owner = yield* db.memberAgentConversationParticipant.findFirstOrThrow({
          where: { conversationId, memberId: BRUNO_MEMBER_ID },
        });

        expect(replied.lastParticipatedAt.getTime()).toBeGreaterThan(sharedAt.getTime());
        expect(replied.sharedAt?.getTime()).toStrictEqual(sharedAt.getTime());
        expect(silent.lastParticipatedAt.getTime()).toStrictEqual(sharedAt.getTime());
        expect(silent.sharedReplyAt).toBeNull();
        expect(owner.lastParticipatedAt.getTime()).toBeGreaterThan(sharedAt.getTime());
        expect(owner.sharedReplyAt).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "stamps the reply on the sender's own share-created row",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const conversationId = createId();
        const sharedAt = new Date("2026-01-01T00:00:00.000Z");

        yield* db.memberAgentConversation.create({
          data: {
            id: conversationId,
            memberId: BRUNO_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            title: "New Chat",
          },
        });
        yield* db.sharedMemberToMemberAgentConversation.create({
          data: {
            id: createId(),
            conversationId,
            memberId: FABIA_MEMBER_ID,
            permission: "readWrite",
            grantedById: BRUNO_MEMBER_ID,
          },
        });
        yield* db.memberAgentConversationParticipant.create({
          data: {
            id: createId(),
            conversationId,
            memberId: FABIA_MEMBER_ID,
            lastParticipatedAt: sharedAt,
            sharedAt,
          },
        });

        yield* runMutator(aiServerMutators.startGeneration, {
          args: startGenerationArgs(conversationId),
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        });

        const replier = yield* db.memberAgentConversationParticipant.findFirstOrThrow({
          where: { conversationId, memberId: FABIA_MEMBER_ID },
        });

        expect(replier.sharedAt?.getTime()).toStrictEqual(sharedAt.getTime());
        expect(replier.sharedReplyAt?.getTime()).toBeGreaterThan(sharedAt.getTime());
        expect(replier.lastParticipatedAt.getTime()).toStrictEqual(
          replier.sharedReplyAt?.getTime(),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "reuses the existing participant row on a follow-up turn",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;
        const bgJobs = yield* BackgroundJobsTest;

        const conversationId = createId();
        const opening = startGenerationArgs(conversationId);

        yield* runMutator(aiServerMutators.startGeneration, {
          args: opening,
          ctx: brunoContext,
        });

        const seeded = yield* db.memberAgentConversationParticipant.findFirstOrThrow({
          where: { conversationId, memberId: BRUNO_MEMBER_ID },
        });

        yield* updateConversationState({ conversationId, data: { generationRequestedAt: null } });

        const parentBeforeFollowUp = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: conversationId },
        });
        const firstJobs = yield* bgJobs.getScheduledJobs;
        const { unlockId: firstUnlockId } = (firstJobs[0]?.payload ?? {}) as { unlockId: string };

        yield* redis.synchronizedMutex(conversationId, { unlockId: firstUnlockId }).unlock;

        const followUp = startGenerationArgs(conversationId);

        const result = yield* runMutator(aiServerMutators.startGeneration, {
          args: followUp,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const participants = yield* db.memberAgentConversationParticipant.findMany({
          where: { conversationId },
        });

        expect(
          yield* db.memberAgentConversation.findUniqueOrThrow({ where: { id: conversationId } }),
        ).toStrictEqual(parentBeforeFollowUp);
        expect(
          yield* db.memberAgentConversationState.findUniqueOrThrow({
            where: { id: conversationId },
          }),
        ).toMatchObject({
          generationRequestedById: BRUNO_MEMBER_ID,
          eventCount: 4,
          messageCount: 4,
        });
        expect(participants).toHaveLength(1);
        expect(participants[0]?.id).toBe(seeded.id);
        expect(participants[0]?.lastParticipatedAt.getTime()).toBeGreaterThanOrEqual(
          seeded.lastParticipatedAt.getTime(),
        );

        const events = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId, parentId: null },
          orderBy: { sortPath: "asc" },
        });

        expect(events.map(({ id }) => id)).toStrictEqual([
          opening.eventId,
          opening.assistantEventId,
          followUp.eventId,
          followUp.assistantEventId,
        ]);

        const jobs = yield* bgJobs.getScheduledJobs;
        const { unlockId } = (jobs.at(-1)?.payload ?? {}) as { unlockId: string };

        yield* redis.synchronizedMutex(conversationId, { unlockId }).unlock;
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "commits finalized attachments in message order before scheduling generation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;
        const bgJobs = yield* BackgroundJobsTest;

        const conversationId = createId();
        const args = startGenerationArgs(conversationId);
        const attachmentIds = [createId(), createId()];

        yield* Effect.forEach(
          attachmentIds,
          (id, position) =>
            db.fileUpload.create({
              data: {
                id,
                fileName: `attachment-${position}.txt`,
                mimeType: "text/plain",
                fileSize: position + 1,
                memberId: BRUNO_MEMBER_ID,
                uploadLocation: null,
                locationId: args.userMessage.id,
                bucket: "agent-attachments-test",
                objectUrl: `${REINTERSECT_ORG_ID}/${conversationId}/${args.userMessage.id}/${id}-attachment-${position}.txt`,
                status: "Uploaded",
                agentAttachmentSource: position === 0 ? "Picker" : "Clipboard",
              },
            }),
          { discard: true },
        );

        yield* runMutator(aiServerMutators.startGeneration, {
          args: { ...args, attachmentIds },
          ctx: brunoContext,
        });

        const relations = yield* db.memberAgentConversationAttachment.findMany({
          where: { userMessageId: args.userMessage.id },
          orderBy: { position: "asc" },
        });
        const jobs = yield* bgJobs.getScheduledJobs;

        expect(relations.map(({ fileUploadId }) => fileUploadId)).toStrictEqual(attachmentIds);
        expect(jobs.filter((job) => job.jobId === "run-generation")).toHaveLength(1);
        expect(
          jobs
            .filter((job) => job.jobId === "sync-asset-to-meilisearch")
            .map(({ payload }) => payload),
        ).toStrictEqual(attachmentIds.map((fileUploadId) => ({ fileUploadId })));

        const { unlockId } = (jobs.find((job) => job.jobId === "run-generation")?.payload ??
          {}) as { unlockId: string };
        yield* redis.synchronizedMutex(conversationId, { unlockId }).unlock;
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects an attachment owned by another member without accepting the message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const conversationId = createId();
        const args = startGenerationArgs(conversationId);
        const attachmentId = createId();

        yield* db.fileUpload.create({
          data: {
            id: attachmentId,
            fileName: "foreign.txt",
            mimeType: "text/plain",
            fileSize: 1,
            memberId: FABIA_MEMBER_ID,
            uploadLocation: null,
            locationId: args.userMessage.id,
            bucket: "agent-attachments-test",
            objectUrl: `${REINTERSECT_ORG_ID}/${conversationId}/${args.userMessage.id}/foreign.txt`,
            status: "Uploaded",
            agentAttachmentSource: "Picker",
          },
        });

        const result = yield* runMutator(aiServerMutators.startGeneration, {
          args: { ...args, attachmentIds: [attachmentId] },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "One or more attachments are not finalized for this message.",
            }),
          ),
        );
        expect(
          yield* db.memberAgentConversationUserMessage.findUnique({
            where: { id: args.userMessage.id },
          }),
        ).toBeNull();
        expect(
          (yield* bgJobs.getScheduledJobs).filter((job) => job.jobId === "run-generation"),
        ).toHaveLength(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "moves a conversation without a state row into state and leaves the sort keys for turn end",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;
        const bgJobs = yield* BackgroundJobsTest;

        const conversationId = createId();
        const lastMessageAt = new Date(Date.UTC(2026, 0, 1));

        yield* db.memberAgentConversation.create({
          data: {
            id: conversationId,
            memberId: BRUNO_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            title: "New Chat",
            modelProvider: "OpenAICodex",
            modelId: "gpt-5.5",
            legacyHasError: true,
            legacyEventCount: 4,
            legacyMessageCount: 3,
            lastMessageAt,
          },
        });

        const result = yield* runMutator(aiServerMutators.startGeneration, {
          args: startGenerationArgs(conversationId),
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: conversationId },
          include: { state: true },
        });

        expect(conversation.legacyHasError).toBe(false);
        expect(conversation.lastMessageAt).toStrictEqual(lastMessageAt);
        expect(conversation.state).toMatchObject({
          generationRequestedById: BRUNO_MEMBER_ID,
          hasError: false,
          eventCount: 6,
          messageCount: 5,
        });

        const jobs = yield* bgJobs.getScheduledJobs;
        const { unlockId } = (jobs.find((job) => job.jobId === "run-generation")?.payload ??
          {}) as { unlockId: string };

        yield* redis.synchronizedMutex(conversationId, { unlockId }).unlock;
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

const FAILED_TURN_PARTS = [
  { type: "step-start" },
  {
    type: "data-agentError",
    id: "agent-error",
    data: {
      kind: "provider-billing",
      phase: "failed",
      provider: "OpenAICodex",
      title: "OpenAI needs billing attention",
      retryable: false,
    },
  },
] as unknown[] as TranscriptPart[];

const seedFailedTurn = Effect.fn("test.seedFailedTurn")(function* () {
  const db = yield* PrismaService;
  const conversationId = createId();
  const userMessageId = createId();
  const assistantMessageId = createId();
  const userEventId = createUlid(Date.now());
  const assistantEventId = createUlid(Date.now() + 1);

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "New Chat",
      modelProvider: "OpenAICodex",
      modelId: "gpt-5.5",
      state: { create: { hasError: true, eventCount: 2, messageCount: 2 } },
    },
  });
  yield* db.memberAgentConversationUserMessage.create({
    data: {
      id: userMessageId,
      conversationId,
      authorId: BRUNO_MEMBER_ID,
      content: validParagraphContent,
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: userEventId, conversationId, sortPath: userEventId, userMessageId },
  });
  const rows = transcriptRows({
    conversationId,
    parentEvent: { id: assistantEventId, sortPath: assistantEventId },
    message: { id: assistantMessageId, parts: FAILED_TURN_PARTS },
    settled: true,
  });

  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: assistantMessageId,
      conversationId,
      triggeredById: BRUNO_MEMBER_ID,
      message: { id: assistantMessageId, role: "assistant", parts: [] },
      ...rows.message,
      modelProvider: "OpenAICodex",
      modelId: "gpt-5.5",
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: assistantEventId, conversationId, sortPath: assistantEventId, assistantMessageId },
  });
  yield* db.memberAgentConversationAssistantSegment.createMany({
    data: rows.segments.map(toPrismaSegmentCreate),
  });
  yield* db.memberAgentConversationEvent.createMany({ data: rows.events });
  yield* db.memberAgentConversationAssistantItem.createMany({ data: rows.items });
  yield* db.memberAgentConversationAssistantItemDetail.createMany({ data: rows.details });

  return { conversationId, assistantMessageId };
});

describe("[zero.server] ai.continueGeneration", () => {
  it.effect(
    "stages the continuation, locks the mutex, and schedules a run without a new message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;
        const bgJobs = yield* BackgroundJobsTest;

        const { conversationId, assistantMessageId } = yield* seedFailedTurn();
        const streamId = createId();

        const result = yield* runMutator(aiServerMutators.continueGeneration, {
          args: { conversationId, assistantMessageId, streamId },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const state = yield* db.memberAgentConversationState.findUniqueOrThrow({
          where: { id: conversationId },
        });

        expect(state.generationRequestedAt).not.toBeNull();
        expect(state.hasError).toBe(false);
        expect(state.eventCount).toBe(2);
        expect(
          yield* db.memberAgentConversationEvent.count({
            where: { conversationId, parentId: { not: null } },
          }),
        ).toBeGreaterThan(0);

        const jobs = yield* bgJobs.getScheduledJobs;
        const generationJobs = jobs.filter((job) => job.jobId === "run-generation");

        expect(generationJobs).toHaveLength(1);
        expect(generationJobs[0]?.idempotencyKey).toBe(streamId);
        expect(generationJobs[0]?.payload).toMatchObject({
          chatId: conversationId,
          conversationType: "reintersect",
          streamId,
          memberId: BRUNO_MEMBER_ID,
          modelProvider: "OpenAICodex",
          modelId: "gpt-5.5",
        });
        expect(generationJobs[0]?.payload).not.toHaveProperty("newUiMessage");
        expect(generationJobs[0]?.payload).not.toHaveProperty("assistantMessageId");

        const { unlockId } = (generationJobs[0]?.payload ?? {}) as { unlockId: string };

        expect(yield* redis.synchronizedMutex(conversationId).isLocked).toBe(true);

        yield* redis.synchronizedMutex(conversationId, { unlockId }).unlock;
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "refuses to continue while the previous run still holds the conversation mutex",
    Effect.fn(
      function* () {
        const redis = yield* RedisClientService;
        const bgJobs = yield* BackgroundJobsTest;

        const { conversationId, assistantMessageId } = yield* seedFailedTurn();
        const mutex = redis.synchronizedMutex(conversationId);

        yield* mutex.unsafeLock;

        const result = yield* runMutator(aiServerMutators.continueGeneration, {
          args: { conversationId, assistantMessageId, streamId: createId() },
          ctx: brunoContext,
        }).pipe(Effect.exit, Effect.ensuring(mutex.forceRelease.pipe(Effect.ignore)));

        expect(result).toStrictEqual(
          Exit.fail(
            new GenerationInProgressException({
              message: "A generation is already running for this conversation.",
            }),
          ),
        );
        expect(yield* bgJobs.getScheduledJobs).toHaveLength(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses to continue a reply that a later message already followed",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const { conversationId, assistantMessageId } = yield* seedFailedTurn();
        const laterMessageId = createId();
        const laterEventId = createUlid(Date.now() + 5000);

        yield* db.memberAgentConversationUserMessage.create({
          data: {
            id: laterMessageId,
            conversationId,
            authorId: BRUNO_MEMBER_ID,
            content: validParagraphContent,
          },
        });
        yield* db.memberAgentConversationEvent.create({
          data: {
            id: laterEventId,
            conversationId,
            sortPath: laterEventId,
            userMessageId: laterMessageId,
          },
        });

        const result = yield* runMutator(aiServerMutators.continueGeneration, {
          args: { conversationId, assistantMessageId, streamId: createId() },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "Only the latest reply can be continued." }),
          ),
        );
        expect(yield* bgJobs.getScheduledJobs).toHaveLength(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] ai.regenerateAssistantMessage", () => {
  it.effect(
    "drops the server-written pending chain and footer along with the turn",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;
        const bgJobs = yield* BackgroundJobsTest;

        const conversationId = createId();
        const args = startGenerationArgs(conversationId);

        yield* runMutator(aiServerMutators.startGeneration, { args, ctx: brunoContext });

        const jobs = yield* bgJobs.getScheduledJobs;
        const { unlockId } = (jobs[0]?.payload ?? {}) as { unlockId: string };

        yield* redis.synchronizedMutex(conversationId, { unlockId }).unlock;
        yield* updateConversationState({ conversationId, data: { generationRequestedAt: null } });

        expect(
          yield* db.memberAgentConversationEvent.count({
            where: { parentId: args.assistantEventId },
          }),
        ).toBe(2);

        const result = yield* runMutator(aiServerMutators.regenerateAssistantMessage, {
          args: { conversationId, assistantMessageId: args.assistantMessageId },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.memberAgentConversationEvent.count({
            where: { conversationId, parentId: { not: null } },
          }),
        ).toBe(0);
        expect(
          yield* db.memberAgentConversationAssistantSegment.count({ where: { conversationId } }),
        ).toBe(0);

        const state = yield* db.memberAgentConversationState.findUniqueOrThrow({
          where: { id: conversationId },
        });

        expect(state.eventCount).toBe(1);
        expect(state.messageCount).toBe(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] ai.steerGeneration attachments", () => {
  it.effect(
    "attributes a queued send-now steer to its original product and author",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const conversationId = yield* seedConversation();
        const queuedMessageId = createId();
        yield* db.memberAgentConversationQueuedMessage.create({
          data: {
            id: queuedMessageId,
            conversationId,
            authorId: FABIA_MEMBER_ID,
            kind: "Queued",
            status: "Pending",
            content: validParagraphContent,
            position: nextQueuePosition(null),
            product: "mobile",
          },
        });
        yield* markConversationStreaming(conversationId);
        const args = {
          ...startGenerationArgs(conversationId),
          queuedMessageId,
          userMessageId: createId(),
          participantId: createId(),
        };
        yield* runMutator(aiServerMutators.sendQueuedMessageNow, { args, ctx: brunoContext }).pipe(
          Effect.locally(CurrentProduct, "web"),
        );

        const events = yield* posthog.getCapturedEvents;
        const foreign = events.filter(({ event }) => event === "agent_conversation_foreign_turn");
        expect(foreign).toHaveLength(1);
        expect(foreign[0]?.properties).toMatchObject({
          member_id: FABIA_MEMBER_ID,
          product: "mobile",
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "captures the first foreign steer after commit and skips later turns and replay",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const conversationId = yield* seedConversation(FABIA_MEMBER_ID);
        yield* db.sharedMemberToMemberAgentConversation.create({
          data: {
            id: createId(),
            memberId: BRUNO_MEMBER_ID,
            conversationId,
            permission: "readWrite",
            grantedById: FABIA_MEMBER_ID,
          },
        });
        yield* markConversationStreaming(conversationId);

        const args = {
          ...steerGenerationArgs(conversationId, createId(), []),
          participantId: createId(),
        };
        yield* runMutator(aiServerMutators.steerGeneration, { args, ctx: brunoContext });
        yield* runMutator(aiServerMutators.steerGeneration, { args, ctx: brunoContext });
        yield* runMutator(aiServerMutators.steerGeneration, {
          args: {
            ...steerGenerationArgs(conversationId, createId(), []),
            participantId: createId(),
          },
          ctx: brunoContext,
        });

        const message = yield* db.memberAgentConversationUserMessage.findUniqueOrThrow({
          where: { id: args.userMessage.id },
        });
        const events = yield* posthog.getCapturedEvents;
        const foreign = events.filter(({ event }) => event === "agent_conversation_foreign_turn");

        expect(foreign).toHaveLength(1);
        expect(foreign[0]).toMatchObject({
          distinctId: BRUNO_USER_ID,
          timestamp: message.createdAt,
          properties: {
            conversation_id: conversationId,
            owner_member_id: FABIA_MEMBER_ID,
          },
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "commits attachment rows in order beside the steered message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation();
        const userMessageId = createId();
        const s3State: AttachmentS3State = { copied: [], deleted: [] };
        const attachmentIds = yield* seedAttachmentFiles(conversationId, userMessageId, 2, {
          unfinished: true,
        });

        yield* markConversationStreaming(conversationId);

        const result = yield* runMutator(aiServerMutators.steerGeneration, {
          args: steerGenerationArgs(conversationId, userMessageId, attachmentIds),
          ctx: brunoContext,
        }).pipe(Effect.provide(attachmentS3Layer(s3State)), Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const relations = yield* db.memberAgentConversationAttachment.findMany({
          where: { userMessageId },
          orderBy: { position: "asc" },
        });

        expect(relations.map(({ fileUploadId }) => fileUploadId)).toStrictEqual(attachmentIds);
        expect(s3State.copied).toHaveLength(2);
        expect(s3State.deleted).toHaveLength(2);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "keeps exactly one set of attachment rows when the steer is replayed",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation();
        const userMessageId = createId();
        const attachmentIds = yield* seedAttachmentFiles(conversationId, userMessageId, 2);
        const args = steerGenerationArgs(conversationId, userMessageId, attachmentIds);

        yield* markConversationStreaming(conversationId);

        yield* runMutator(aiServerMutators.steerGeneration, { args, ctx: brunoContext });
        yield* runMutator(aiServerMutators.steerGeneration, { args, ctx: brunoContext });

        const relations = yield* db.memberAgentConversationAttachment.findMany({
          where: { userMessageId },
        });

        expect(relations).toHaveLength(2);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a steer carrying another member's file without landing the message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation();
        const userMessageId = createId();
        const attachmentIds = yield* seedAttachmentFiles(conversationId, userMessageId, 1, {
          memberId: FABIA_MEMBER_ID,
        });

        yield* markConversationStreaming(conversationId);

        const result = yield* runMutator(aiServerMutators.steerGeneration, {
          args: steerGenerationArgs(conversationId, userMessageId, attachmentIds),
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "One or more attachments are not finalized for this message.",
            }),
          ),
        );
        expect(
          yield* db.memberAgentConversationUserMessage.findUnique({ where: { id: userMessageId } }),
        ).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "forwards the attachments to a fresh generation when the conversation is idle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;
        const bgJobs = yield* BackgroundJobsTest;

        const conversationId = yield* seedConversation();
        const userMessageId = createId();
        const attachmentIds = yield* seedAttachmentFiles(conversationId, userMessageId, 2);

        const result = yield* runMutator(aiServerMutators.steerGeneration, {
          args: steerGenerationArgs(conversationId, userMessageId, attachmentIds),
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const relations = yield* db.memberAgentConversationAttachment.findMany({
          where: { userMessageId },
          orderBy: { position: "asc" },
        });
        const jobs = yield* bgJobs.getScheduledJobs;

        expect(relations.map(({ fileUploadId }) => fileUploadId)).toStrictEqual(attachmentIds);
        expect(jobs.filter((job) => job.jobId === "run-generation")).toHaveLength(1);

        const { unlockId } = (jobs.find((job) => job.jobId === "run-generation")?.payload ??
          {}) as { unlockId: string };
        yield* redis.synchronizedMutex(conversationId, { unlockId }).unlock;
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] ai.disconnectProvider", () => {
  it.effect(
    "deletes the account row and drops the cached model list",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const kv = yield* KeyValueStore.KeyValueStore;

      const { id } = yield* db.thirdPartyModelAuth.create({
        data: { userId: BRUNO_USER_ID, provider: "OpenAICodex", providerAccountId: createId() },
      });
      yield* kv.set(MODELS_CACHE_KEY, "[]");

      const result = yield* runMutator(aiServerMutators.disconnectProvider, {
        args: { id },
        ctx: brunoContext,
      }).pipe(Effect.exit);

      expect(result).toStrictEqual(Exit.succeed(undefined));

      const remaining = yield* db.thirdPartyModelAuth.findFirst({
        where: { userId: BRUNO_USER_ID, provider: "OpenAICodex" },
      });

      expect(remaining).toBeNull();
      expect(yield* kv.has(MODELS_CACHE_KEY)).toBe(false);
    }, withDisconnectDeps),
  );

  it.effect(
    "deletes only the targeted account and reports the provider's remaining accounts",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const target = yield* db.thirdPartyModelAuth.create({
        data: { userId: BRUNO_USER_ID, provider: "OpenAICodex", providerAccountId: createId() },
      });
      const sibling = yield* db.thirdPartyModelAuth.create({
        data: { userId: BRUNO_USER_ID, provider: "OpenAICodex", providerAccountId: createId() },
      });
      const otherProvider = yield* db.thirdPartyModelAuth.create({
        data: {
          userId: BRUNO_USER_ID,
          provider: "AnthropicClaudeCode",
          providerAccountId: createId(),
        },
      });

      const result = yield* runMutator(aiServerMutators.disconnectProvider, {
        args: { id: target.id },
        ctx: brunoContext,
      }).pipe(Effect.exit);

      expect(result).toStrictEqual(Exit.succeed(undefined));

      const codexRows = yield* db.thirdPartyModelAuth.findMany({
        where: { userId: BRUNO_USER_ID, provider: "OpenAICodex" },
        select: { id: true },
      });
      const keptOtherProvider = yield* db.thirdPartyModelAuth.findUnique({
        where: { id: otherProvider.id },
      });
      const events = yield* posthog.getCapturedEvents;
      const disconnected = events.filter(({ event }) => event === "model_provider_disconnected");

      expect(codexRows).toStrictEqual([{ id: sibling.id }]);
      expect(keptOtherProvider).not.toBeNull();
      expect(disconnected).toHaveLength(1);
      expect(disconnected[0]).toMatchObject({
        distinctId: BRUNO_USER_ID,
        properties: { model_provider: "OpenAICodex", remaining_accounts: 1 },
      });
    }, withDisconnectDeps),
  );

  it.effect(
    "leaves another user's account in place",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const foreign = yield* db.thirdPartyModelAuth.create({
        data: { userId: FABIA_USER_ID, provider: "OpenAICodex", providerAccountId: createId() },
      });

      const result = yield* runMutator(aiServerMutators.disconnectProvider, {
        args: { id: foreign.id },
        ctx: brunoContext,
      }).pipe(Effect.exit);

      const kept = yield* db.thirdPartyModelAuth.findUnique({ where: { id: foreign.id } });
      const events = yield* posthog.getCapturedEvents;

      expect(Exit.isFailure(result)).toBe(true);
      expect(kept?.userId).toBe(FABIA_USER_ID);
      expect(events.filter(({ event }) => event === "model_provider_disconnected")).toHaveLength(0);
    }, withDisconnectDeps),
  );
});

describe("[zero.server] ai.startGeneration sharing", () => {
  it.effect(
    "schedules the generation for a grantee under the sender's identity",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

        yield* db.sharedMemberToMemberAgentConversation.create({
          data: {
            id: createId(),
            conversationId,
            memberId: FABIA_MEMBER_ID,
            permission: "readWrite",
            grantedById: BRUNO_MEMBER_ID,
          },
        });

        const args = startGenerationArgs(conversationId);
        const result = yield* runMutator(aiServerMutators.startGeneration, {
          args: { ...args, participantId: createId() },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* bgJobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "run-generation",
            idempotencyKey: args.streamId,
            payload: expect.objectContaining({ memberId: FABIA_MEMBER_ID }),
          }),
        );

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: conversationId },
          include: { state: true },
        });

        expect(conversation.hasMultipleParticipants).toBe(true);
        expect(conversation.state?.generationRequestedById).toBe(FABIA_MEMBER_ID);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects the send when the caller lacks model credentials",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID);

        const result = yield* runMutator(aiServerMutators.startGeneration, {
          args: startGenerationArgs(conversationId),
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "Connect this model provider before sending.",
            }),
          ),
        );
      },
      Effect.provide(
        Layer.mergeAll(
          createServerTestLayer({ seed: true }),
          makeUserModelCredentialsTestLayer({ hasCredentials: false }),
        ),
      ),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] ai.editUserMessage", () => {
  it.effect(
    "rejects edited content carrying the system metadata sentinel",
    Effect.fn(
      function* () {
        const result = yield* runMutator(aiServerMutators.editUserMessage, {
          args: {
            conversationId: createId(),
            userMessageId: createId(),
            content: sentinelParagraph,
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expectParseError(result, "Content contains a reserved system character");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "schedules one re-extraction per edited message behind a deduplication key",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const conversationId = yield* seedConversation();
        const userMessageId = createId();
        const eventId = createUlid(Date.now());

        yield* db.memberAgentConversationUserMessage.create({
          data: {
            id: userMessageId,
            conversationId,
            authorId: BRUNO_MEMBER_ID,
            content: validParagraphContent,
          },
        });
        yield* db.memberAgentConversationEvent.create({
          data: { id: eventId, conversationId, sortPath: eventId, userMessageId },
        });

        const result = yield* runMutator(aiServerMutators.editUserMessage, {
          args: { conversationId, userMessageId, content: validParagraphContent },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const jobs = yield* bgJobs.getScheduledJobs;

        expect(jobs.filter(({ jobId }) => jobId === "re-extract-edited-message")).toStrictEqual([
          expect.objectContaining({
            payload: { conversationId, userMessageId },
            options: expect.objectContaining({
              deduplication: expect.objectContaining({
                id: `memory-edit:${conversationId}:${userMessageId}`,
              }),
            }),
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] ai.enqueueMessage attachments", () => {
  it.effect(
    "accepts an attachment-only queued message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation();
        const id = createId();
        const attachmentIds = yield* seedAttachmentFiles(conversationId, id, 1);

        const result = yield* runMutator(aiServerMutators.enqueueMessage, {
          args: { ...enqueueMessageArgs({ conversationId, id, attachmentIds }), content: emptyDoc },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const row = yield* db.memberAgentConversationQueuedMessage.findUniqueOrThrow({
          where: { id },
        });

        expect(row.attachmentIds).toStrictEqual(attachmentIds);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "still rejects an empty message with no attachments",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation();

        const result = yield* runMutator(aiServerMutators.enqueueMessage, {
          args: {
            ...enqueueMessageArgs({ conversationId, id: createId(), attachmentIds: [] }),
            content: emptyDoc,
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expectParseError(result, "Content is empty");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "queues the row and its attachments reserved under the queue row id",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const conversationId = yield* seedConversation();
        const id = createId();
        const s3State: AttachmentS3State = { copied: [], deleted: [] };
        const attachmentIds = yield* seedAttachmentFiles(conversationId, id, 2, {
          unfinished: true,
        });

        const result = yield* runMutator(aiServerMutators.enqueueMessage, {
          args: enqueueMessageArgs({ conversationId, id, attachmentIds }),
          ctx: brunoContext,
        }).pipe(Effect.provide(attachmentS3Layer(s3State)), Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const row = yield* db.memberAgentConversationQueuedMessage.findUniqueOrThrow({
          where: { id },
        });

        expect(row.attachmentIds).toStrictEqual(attachmentIds);
        expect(s3State.copied).toHaveLength(2);
        expect(s3State.deleted).toHaveLength(2);
        expect(yield* bgJobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "drain-queued-messages",
            idempotencyKey: `enqueue-${id}`,
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a queued message carrying another member's file",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation();
        const id = createId();
        const attachmentIds = yield* seedAttachmentFiles(conversationId, id, 1, {
          memberId: FABIA_MEMBER_ID,
        });

        const result = yield* runMutator(aiServerMutators.enqueueMessage, {
          args: enqueueMessageArgs({ conversationId, id, attachmentIds }),
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(notFinalized));
        expect(
          yield* db.memberAgentConversationQueuedMessage.findUnique({ where: { id } }),
        ).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a queued message whose files are reserved for another message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation();
        const id = createId();
        const attachmentIds = yield* seedAttachmentFiles(conversationId, createId(), 1);

        const result = yield* runMutator(aiServerMutators.enqueueMessage, {
          args: enqueueMessageArgs({ conversationId, id, attachmentIds }),
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(notFinalized));
        expect(
          yield* db.memberAgentConversationQueuedMessage.findUnique({ where: { id } }),
        ).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "does not reassign an attachment already committed to another message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation();
        const id = createId();
        const claimedMessageId = createId();
        const attachmentIds = yield* seedAttachmentFiles(conversationId, id, 1);

        yield* db.memberAgentConversationUserMessage.create({
          data: {
            id: claimedMessageId,
            conversationId,
            authorId: BRUNO_MEMBER_ID,
            content: validParagraphContent,
          },
        });
        yield* db.memberAgentConversationAttachment.create({
          data: {
            id: createId(),
            fileUploadId: attachmentIds[0],
            userMessageId: claimedMessageId,
            position: 0,
          },
        });

        const result = yield* runMutator(aiServerMutators.enqueueMessage, {
          args: enqueueMessageArgs({ conversationId, id, attachmentIds }),
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(notFinalized));
        expect(
          yield* db.memberAgentConversationAttachment.findUnique({
            where: { fileUploadId: attachmentIds[0] },
          }),
        ).toMatchObject({ userMessageId: claimedMessageId });
        expect(
          yield* db.memberAgentConversationQueuedMessage.findUnique({ where: { id } }),
        ).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "returns a safe retryable error when attachment preparation fails",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation();
        const id = createId();
        const attachmentIds = yield* seedAttachmentFiles(conversationId, id, 1, {
          unfinished: true,
        });
        const s3State: AttachmentS3State = { copied: [], deleted: [], failCopy: true };

        const result = yield* runMutator(aiServerMutators.enqueueMessage, {
          args: enqueueMessageArgs({ conversationId, id, attachmentIds }),
          ctx: brunoContext,
        }).pipe(Effect.provide(attachmentS3Layer(s3State)), Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "One or more attachments could not be prepared. Please try again.",
            }),
          ),
        );
        expect(
          yield* db.memberAgentConversationQueuedMessage.findUnique({ where: { id } }),
        ).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a queued message whose upload never finished",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation();
        const id = createId();
        const attachmentIds = yield* seedAttachmentFiles(conversationId, id, 1);

        yield* db.fileUpload.updateMany({
          where: { id: { in: attachmentIds } },
          data: { status: "Pending" },
        });

        const result = yield* runMutator(aiServerMutators.enqueueMessage, {
          args: enqueueMessageArgs({ conversationId, id, attachmentIds }),
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(notFinalized));
        expect(
          yield* db.memberAgentConversationQueuedMessage.findUnique({ where: { id } }),
        ).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a queued message over the total attachment byte budget",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation();
        const id = createId();
        const attachmentIds = yield* seedAttachmentFiles(conversationId, id, 1);

        yield* db.fileUpload.updateMany({
          where: { id: { in: attachmentIds } },
          data: { fileSize: MAX_MESSAGE_ATTACHMENT_BYTES + 1 },
        });

        const result = yield* runMutator(aiServerMutators.enqueueMessage, {
          args: enqueueMessageArgs({ conversationId, id, attachmentIds }),
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(notFinalized));
        expect(
          yield* db.memberAgentConversationQueuedMessage.findUnique({ where: { id } }),
        ).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] ai.resumeQueue", () => {
  it.effect(
    "clears the pause latch and schedules the drain safety net",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const conversationId = yield* seedConversation();

        yield* updateConversationState({ conversationId, data: { queuePausedAt: new Date() } });

        const result = yield* runMutator(aiServerMutators.resumeQueue, {
          args: { conversationId },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const state = yield* db.memberAgentConversationState.findUniqueOrThrow({
          where: { id: conversationId },
        });

        expect(state.queuePausedAt).toBeNull();
        expect(yield* bgJobs.getScheduledJobs).toContainEqual(
          expect.objectContaining({
            jobId: "drain-queued-messages",
            idempotencyKey: `resume-${conversationId}`,
          }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] ai.removeQueuedMessage", () => {
  it.effect(
    "drops a pending row and its unattached files",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation();
        const id = createId();
        const attachmentIds = yield* seedAttachmentFiles(conversationId, id, 2);

        yield* runMutator(aiServerMutators.enqueueMessage, {
          args: enqueueMessageArgs({ conversationId, id, attachmentIds }),
          ctx: brunoContext,
        });

        const result = yield* runMutator(aiServerMutators.removeQueuedMessage, {
          args: { conversationId, id },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.memberAgentConversationQueuedMessage.findUnique({ where: { id } }),
        ).toBeNull();
        expect(
          yield* db.fileUpload.findMany({ where: { id: { in: attachmentIds } } }),
        ).toHaveLength(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "leaves a claimed row and its files untouched",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation();
        const id = createId();
        const attachmentIds = yield* seedAttachmentFiles(conversationId, id, 2);

        yield* runMutator(aiServerMutators.enqueueMessage, {
          args: enqueueMessageArgs({ conversationId, id, attachmentIds }),
          ctx: brunoContext,
        });

        yield* db.memberAgentConversationQueuedMessage.update({
          where: { id },
          data: { status: "Claimed", claimId: createId(), claimedAt: new Date() },
        });

        const result = yield* runMutator(aiServerMutators.removeQueuedMessage, {
          args: { conversationId, id },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.memberAgentConversationQueuedMessage.findUnique({ where: { id } }),
        ).not.toBeNull();
        expect(
          yield* db.fileUpload.findMany({ where: { id: { in: attachmentIds } } }),
        ).toHaveLength(2);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
