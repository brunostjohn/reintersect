import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { RedisClientService, RedisKeyValueStoreLayer } from "@reintersect/effect/services";
import { makeUserModelCredentialsTestLayer, RedisTestLayer } from "@reintersect/effect/test";
import { SYSTEM_METADATA_OPEN_TAG, SYSTEM_METADATA_SENTINEL } from "@reintersect/effect/utils";
import {
  GenerationInProgressException,
  NotAllowedException,
} from "@reintersect/zero/effect/errors";
import { Effect, Exit, Layer } from "effect";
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
    data: { id, memberId, organizationId: REINTERSECT_ORG_ID, title: "New Chat" },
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
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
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
      Effect.provide(createAllDbsLayer({ seed: true })),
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
        });

        expect(message).toBeNull();
        expect(events).toHaveLength(0);
        expect(conversation.memberId).toBe(FABIA_MEMBER_ID);
        expect(conversation.generationRequestedAt).toBeNull();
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
        });

        expect(conversation.memberId).toBe(BRUNO_MEMBER_ID);
        expect(conversation.generationRequestedAt).not.toBeNull();
        expect(conversation.ongoingStreamId).toBeNull();
        expect(conversation.eventCount).toBe(2);
        expect(conversation.messageCount).toBe(2);

        const events = yield* db.memberAgentConversationEvent.findMany({
          where: { conversationId },
          orderBy: { sortPath: "asc" },
          include: { assistantMessage: true },
        });

        expect(events.map(({ id }) => id)).toStrictEqual([args.eventId, args.assistantEventId]);
        expect(events[1]?.assistantMessage?.message).toStrictEqual({
          id: args.assistantMessageId,
          role: "assistant",
          parts: [{ type: "step-start", startedAt: args.startedAt }],
          metadata: { timing: { startedAt: args.startedAt, steps: [] } },
        });

        const jobs = yield* bgJobs.getScheduledJobs;
        const generationJobs = jobs.filter((job) => job.jobId === "run-generation");

        expect(generationJobs).toHaveLength(1);
        expect(generationJobs[0]?.idempotencyKey).toBe(args.streamId);
        expect(generationJobs[0]?.payload).toMatchObject({
          chatId: conversationId,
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
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const conversationId = yield* seedConversation();

        yield* db.memberAgentConversation.update({
          where: { id: conversationId },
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

  it.effect(
    "replays idempotently without a second job or double-counted rows",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;
        const bgJobs = yield* BackgroundJobsTest;

        const conversationId = createId();
        const args = startGenerationArgs(conversationId);

        yield* runMutator(aiServerMutators.startGeneration, { args, ctx: brunoContext });

        const replay = yield* runMutator(aiServerMutators.startGeneration, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(replay).toStrictEqual(Exit.succeed(undefined));

        const jobs = yield* bgJobs.getScheduledJobs;

        expect(jobs.filter((job) => job.jobId === "run-generation")).toHaveLength(1);

        const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
          where: { id: conversationId },
        });

        expect(conversation.eventCount).toBe(2);
        expect(conversation.messageCount).toBe(2);

        const { unlockId } = (jobs[0]?.payload ?? {}) as { unlockId: string };

        yield* redis.synchronizedMutex(conversationId, { unlockId }).unlock;
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] ai.disconnectProvider", () => {
  it.effect(
    "deletes the provider row and drops the cached model list",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const kv = yield* KeyValueStore.KeyValueStore;

      yield* db.thirdPartyModelAuth.create({
        data: { userId: BRUNO_USER_ID, provider: "OpenAICodex" },
      });
      yield* kv.set(MODELS_CACHE_KEY, "[]");

      const result = yield* runMutator(aiServerMutators.disconnectProvider, {
        args: { provider: "OpenAICodex" },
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
        });

        expect(conversation.hasMultipleParticipants).toBe(true);
        expect(conversation.generationRequestedById).toBe(FABIA_MEMBER_ID);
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
});
