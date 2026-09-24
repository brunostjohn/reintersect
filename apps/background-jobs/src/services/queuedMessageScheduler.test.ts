import type { AgentQueuedMessageKind, AgentTaskContinuationState } from "@reintersect/database";
import type { ScheduledJob } from "#exports/services/jobScheduling";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AddJobError,
  BackgroundJobsTest,
  BackgroundJobsTestLayer,
  TestLayer as WorkerTestLayer,
} from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  MANUAL_COMPACTION_STALE_MS,
  ModelProvider,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { RedisClientService } from "@reintersect/effect/services";
import { TestLayer as ServicesTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Clock, Duration, Effect, Exit, Layer, Option } from "effect";
import { upsertChatAndGetMessages } from "#ai/upsertChatAndGetMessages";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { QueuedMessageScheduling } from "#services/queuedMessageScheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { QueuedMessageSchedulerLive } from "./queuedMessageScheduler";

const CONVERSATION_ID = "conversation-1";
const ROW_ID = "queued-1";
const DRAIN_MODEL_ID = "gpt-5.5";

const DOC = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Queued question" }] }],
} satisfies PrismaJson.TiptapDocument;

const failingRunGenerationSchedule = (jobId: string) =>
  jobId === "run-generation"
    ? Effect.fail(new AddJobError({ jobId, originalError: Option.none() }))
    : Effect.succeed({});

const FailingRunGenerationJobsLayer = Layer.mergeAll(
  Layer.succeed(BackgroundJobsTest, { getScheduledJobs: Effect.succeed<ScheduledJob[]>([]) }),
  Layer.succeed(BackgroundJobs, failingRunGenerationSchedule as unknown as BackgroundJobs),
);

interface ContinuationClause {
  readonly continuationState: AgentTaskContinuationState;
  readonly continuationClaimedAt?: { readonly gte: Date };
}

interface ContinuationTaskState {
  readonly continuationState: AgentTaskContinuationState | undefined;
  readonly continuationClaimedAt: Date;
}

const continuationClauseMatches = (clause: ContinuationClause, task: ContinuationTaskState) =>
  clause.continuationState === task.continuationState &&
  (clause.continuationClaimedAt === undefined ||
    task.continuationClaimedAt >= clause.continuationClaimedAt.gte);

interface QueueFixtureOptions {
  readonly kind?: "Queued" | "Steer" | "Compact";
  readonly compactionPending?: boolean;
  readonly status?: "Pending" | "Claimed";
  readonly claimedAt?: Date | null;
  readonly queuePausedAt?: Date | null;
  readonly ongoingStreamId?: string | null;
  readonly continuationState?: AgentTaskContinuationState;
  readonly continuationClaimedAt?: Date;
  readonly mutexHeld?: boolean;
  readonly runAlive?: boolean;
  readonly authorDeactivated?: boolean;
  readonly messageDelivered?: boolean;
  readonly conversationOwnerId?: string;
  readonly runGenerationScheduleFails?: boolean;
}

const queueFixture = (options: QueueFixtureOptions = {}) => {
  const kind = options.kind ?? "Queued";
  const updates: Array<Record<string, unknown>> = [];
  const deletes: Array<Record<string, unknown>> = [];
  const conversationUpdates: Array<Record<string, unknown>> = [];
  const systemEventCreates: Array<Record<string, unknown>> = [];
  const placeholderDeletes: Array<Record<string, unknown>> = [];
  const mutexUnlocks: Array<string | null> = [];
  const matchesKind = (wanted: string | { in: string[] }) =>
    typeof wanted === "string" ? wanted === kind : wanted.in.includes(kind);
  const row = {
    id: ROW_ID,
    conversationId: CONVERSATION_ID,
    authorId: "member-2",
    kind,
    status: options.status ?? "Pending",
    content: DOC,
    position: "V",
    eventId: kind === "Steer" ? "event-1" : null,
    claimId: null,
    claimedAt: options.claimedAt ?? null,
    consumedAt: null,
    drainAttempts: 0,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    author: {
      id: "member-2",
      deactivated: options.authorDeactivated ?? false,
      organizationId: "organization-1",
    },
    conversation: {
      id: CONVERSATION_ID,
      memberId: options.conversationOwnerId ?? "member-1",
      organizationId: "organization-1",
      modelProvider: "openai.responses",
      modelId: "gpt-5",
      reasoningEffort: "high",
      deletedAt: null,
    },
  };

  const backgroundJobsLayer =
    (options.runGenerationScheduleFails ?? false)
      ? FailingRunGenerationJobsLayer
      : BackgroundJobsTestLayer;

  const layer = QueuedMessageSchedulerLive.pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        backgroundJobsLayer,
        Layer.succeed(PrismaService, {
          $transaction: (effect: Effect.Effect<unknown>) => effect,
          memberAgentConversationSystemEvent: {
            findMany: () =>
              Effect.succeed(
                (options.compactionPending ?? false)
                  ? [{ id: "compaction-9", data: { status: "pending" }, createdAt: new Date(0) }]
                  : [],
              ),
            create: (args: { data: Record<string, unknown> }) => {
              systemEventCreates.push(args.data);

              return Effect.succeed({ id: "compaction-1", ...args.data });
            },
            deleteMany: () => Effect.succeed({ count: 1 }),
          },
          memberAgentConversation: {
            findUnique: () =>
              Effect.succeed({
                ongoingStreamId: options.ongoingStreamId ?? null,
                generationRequestedAt: null,
                queuePausedAt: options.queuePausedAt ?? null,
              }),
            update: (args: Record<string, unknown>) => {
              conversationUpdates.push(args);

              return Effect.succeed({});
            },
            updateMany: (args: Record<string, unknown>) => {
              conversationUpdates.push(args);

              return Effect.succeed({ count: 1 });
            },
          },
          memberAgentConversationAssistantMessage: {
            upsert: () => Effect.succeed({}),
            deleteMany: (args: Record<string, unknown>) => {
              placeholderDeletes.push(args);

              return Effect.succeed({ count: 1 });
            },
          },
          memberAgentConversationEvent: {
            findFirst: () => Effect.succeed(null),
            upsert: () => Effect.succeed({}),
            create: (args: { data: unknown }) => Effect.succeed(args.data),
            deleteMany: (args: Record<string, unknown>) => {
              placeholderDeletes.push(args);

              return Effect.succeed({ count: 1 });
            },
          },
          memberAgentConversationTask: {
            findFirst: (args: { where: { OR: ReadonlyArray<ContinuationClause> } }) =>
              Effect.succeed(
                args.where.OR.some((clause) =>
                  continuationClauseMatches(clause, {
                    continuationState: options.continuationState,
                    continuationClaimedAt: options.continuationClaimedAt ?? new Date(0),
                  }),
                )
                  ? { id: "task-1" }
                  : null,
              ),
          },
          memberAgentConversationQueuedMessage: {
            findFirst: (args: { where: { kind: string | { in: string[] } } }) =>
              Effect.succeed(matchesKind(args.where.kind) ? row : null),
            findUniqueOrThrow: () => Effect.succeed(row),
            updateMany: (args: Record<string, unknown>) => {
              updates.push(args);

              return Effect.succeed({ count: 1 });
            },
            deleteMany: (args: Record<string, unknown>) => {
              deletes.push(args);

              return Effect.succeed({ count: 1 });
            },
          },
          memberAgentConversationUserMessage: {
            findUnique: () =>
              Effect.succeed((options.messageDelivered ?? false) ? { id: ROW_ID } : null),
          },
        } as unknown as PrismaService),
        Layer.succeed(RedisClientService, {
          synchronizedMutex: (_conversationId: string, mutexOptions?: { unlockId?: string }) => ({
            unsafeLock:
              (options.mutexHeld ?? false)
                ? Effect.fail({ _tag: "MutexLockAlreadyHeldError" })
                : Effect.void,
            passLock: () => Effect.void,
            unlock: Effect.sync(() => {
              mutexUnlocks.push(mutexOptions?.unlockId ?? null);
            }),
            isLocked: Effect.succeed(options.runAlive ?? true),
          }),
        } as unknown as RedisClientService),
      ),
    ),
  );

  return {
    updates,
    deletes,
    conversationUpdates,
    systemEventCreates,
    placeholderDeletes,
    mutexUnlocks,
    layer,
  };
};

describe("QueuedMessageScheduler", () => {
  it.effect("clears a dead run, releases its claims, and pauses the queue", () => {
    const fixture = queueFixture({ ongoingStreamId: "stream-dead", runAlive: false });

    return Effect.gen(function* () {
      const scheduling = yield* QueuedMessageScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduling.scheduleQueueDrain(CONVERSATION_ID);

      expect(yield* jobs.getScheduledJobs).toHaveLength(0);
      expect(fixture.conversationUpdates[0]).toMatchObject({
        where: { id: CONVERSATION_ID, ongoingStreamId: "stream-dead" },
        data: { ongoingStreamId: null, generationRequestedAt: null, hasError: true },
      });
      expect(fixture.updates[0]).toMatchObject({
        where: {
          conversationId: CONVERSATION_ID,
          status: "Claimed",
          claimId: { in: ["stream-dead", "stream-dead-inject", "stream-dead-context"] },
        },
        data: { status: "Pending", claimId: null, claimedAt: null },
      });
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("drains the head queued row into a run with the queued message aboard", () => {
    const fixture = queueFixture();

    return Effect.gen(function* () {
      const scheduling = yield* QueuedMessageScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduling.scheduleQueueDrain(CONVERSATION_ID);

      const scheduled = yield* jobs.getScheduledJobs;
      expect(scheduled).toHaveLength(1);
      expect(scheduled[0]).toMatchObject({
        jobId: "run-generation",
        payload: {
          chatId: CONVERSATION_ID,
          memberId: "member-2",
          queuedMessageId: ROW_ID,
          modelProvider: "openai.responses",
          modelId: "gpt-5",
          reasoningEffort: "high",
          newUiMessage: {
            id: ROW_ID,
            role: "user",
            parts: [{ type: "data-userContent", data: DOC }],
          },
        },
      });
      const payload = scheduled[0]?.payload as {
        streamId: string;
        eventId: string;
        assistantMessageId: string;
      };
      expect(payload.eventId).toBeDefined();
      expect(payload.assistantMessageId).toBeDefined();
      expect(scheduled[0]?.idempotencyKey).toBe(`queued-message-${ROW_ID}-${payload.streamId}`);
      expect(fixture.conversationUpdates[0]).toMatchObject({
        data: { generationRequestedById: "member-2", hasMultipleParticipants: true },
      });
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("drains an unconsumed steer without re-sending its message", () => {
    const fixture = queueFixture({ kind: "Steer" });

    return Effect.gen(function* () {
      const scheduling = yield* QueuedMessageScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduling.scheduleQueueDrain(CONVERSATION_ID);

      const scheduled = yield* jobs.getScheduledJobs;
      expect(scheduled).toHaveLength(1);
      const payload = scheduled[0]?.payload as Record<string, unknown>;
      expect(payload.newUiMessage).toBeUndefined();
      expect(payload.eventId).toBeUndefined();
      expect(payload.queuedMessageId).toBe(ROW_ID);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("skips an already delivered queued message's content", () => {
    const fixture = queueFixture({ messageDelivered: true });

    return Effect.gen(function* () {
      const scheduling = yield* QueuedMessageScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduling.scheduleQueueDrain(CONVERSATION_ID);

      const scheduled = yield* jobs.getScheduledJobs;
      expect(scheduled).toHaveLength(1);
      const payload: Record<string, unknown> | undefined = scheduled[0]?.payload;
      expect(payload).toBeDefined();
      expect(payload?.newUiMessage).toBeUndefined();
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("stays quiet while the queue is paused", () => {
    const fixture = queueFixture({ queuePausedAt: new Date(0) });

    return Effect.gen(function* () {
      const scheduling = yield* QueuedMessageScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduling.scheduleQueueDrain(CONVERSATION_ID);

      expect(yield* jobs.getScheduledJobs).toHaveLength(0);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("stays quiet while a generation is active", () => {
    const fixture = queueFixture({ ongoingStreamId: "stream-9" });

    return Effect.gen(function* () {
      const scheduling = yield* QueuedMessageScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduling.scheduleQueueDrain(CONVERSATION_ID);

      expect(yield* jobs.getScheduledJobs).toHaveLength(0);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect(
    "waits out a fresh manual compaction and re-arms the drain for when it goes stale",
    () => {
      const fixture = queueFixture({ compactionPending: true });

      return Effect.gen(function* () {
        const scheduling = yield* QueuedMessageScheduling;
        const jobs = yield* BackgroundJobsTest;

        yield* scheduling.scheduleQueueDrain(CONVERSATION_ID);

        expect(yield* jobs.getScheduledJobs).toStrictEqual([
          expect.objectContaining({
            jobId: "drain-queued-messages",
            payload: { conversationId: CONVERSATION_ID },
            idempotencyKey: "compaction-compaction-9",
            options: expect.objectContaining({ delay: MANUAL_COMPACTION_STALE_MS }),
          }),
        ]);
        expect(fixture.updates).toHaveLength(0);
      }).pipe(Effect.provide(fixture.layer));
    },
  );

  it.effect("drains a banked compaction into a compact-conversation job", () => {
    const fixture = queueFixture({ kind: "Compact" });

    return Effect.gen(function* () {
      const scheduling = yield* QueuedMessageScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduling.scheduleQueueDrain(CONVERSATION_ID);

      const scheduled = yield* jobs.getScheduledJobs;
      expect(scheduled).toHaveLength(1);
      expect(scheduled[0]).toMatchObject({
        jobId: "compact-conversation",
        idempotencyKey: `compact-${ROW_ID}-compaction-1`,
        payload: {
          chatId: CONVERSATION_ID,
          memberId: "member-2",
          systemEventId: "compaction-1",
          modelProvider: "openai.responses",
          modelId: "gpt-5",
          reasoningEffort: "high",
        },
      });
      expect(fixture.systemEventCreates[0]).toMatchObject({
        conversationId: CONVERSATION_ID,
        actorId: "member-2",
        kind: "compaction",
        data: { status: "pending" },
      });
      expect(fixture.updates.at(-1)).toMatchObject({
        where: { id: ROW_ID, status: "Claimed" },
        data: { status: "Consumed" },
      });
      expect(fixture.conversationUpdates).not.toContainEqual(
        expect.objectContaining({
          data: expect.objectContaining({ generationRequestedAt: expect.anything() }),
        }),
      );
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("lets pending agent task continuations drain first", () => {
    const fixture = queueFixture({ continuationState: "Pending" });

    return Effect.gen(function* () {
      const scheduling = yield* QueuedMessageScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduling.scheduleQueueDrain(CONVERSATION_ID);

      expect(yield* jobs.getScheduledJobs).toHaveLength(0);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("drains a steer while an agent task has not finished yet", () => {
    const fixture = queueFixture({ kind: "Steer", continuationState: "AwaitingCompletion" });

    return Effect.gen(function* () {
      const scheduling = yield* QueuedMessageScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduling.scheduleQueueDrain(CONVERSATION_ID);

      const scheduled = yield* jobs.getScheduledJobs;
      expect(scheduled).toHaveLength(1);
      expect(scheduled[0]?.jobId).toBe("run-generation");
      const payload = scheduled[0]?.payload as Record<string, unknown>;
      expect(payload.queuedMessageId).toBe(ROW_ID);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("defers with an attempt-fenced retry while the conversation mutex is held", () => {
    const fixture = queueFixture({ mutexHeld: true });

    return Effect.gen(function* () {
      const scheduling = yield* QueuedMessageScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduling.scheduleQueueDrain(CONVERSATION_ID);

      expect(yield* jobs.getScheduledJobs).toStrictEqual([
        {
          jobId: "drain-queued-messages",
          payload: { conversationId: CONVERSATION_ID },
          idempotencyKey: `${ROW_ID}-1`,
          options: {
            delay: Duration.toMillis(Duration.seconds(1)),
            attempts: 8,
            backoff: { type: "exponential", delay: 1000 },
          },
        },
      ]);
      expect(fixture.updates[0]).toMatchObject({
        where: { id: ROW_ID, status: "Pending", drainAttempts: 0 },
        data: { drainAttempts: 1 },
      });
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("drops a deactivated author's queued row and moves on", () => {
    const fixture = queueFixture({ authorDeactivated: true });

    return Effect.gen(function* () {
      const scheduling = yield* QueuedMessageScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduling.scheduleQueueDrain(CONVERSATION_ID);

      expect(fixture.deletes[0]).toMatchObject({ where: { id: ROW_ID, status: "Pending" } });
      const scheduled = yield* jobs.getScheduledJobs;
      expect(scheduled).toHaveLength(1);
      expect(scheduled[0]).toMatchObject({
        jobId: "drain-queued-messages",
        idempotencyKey: `ineligible-${ROW_ID}`,
      });
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("reclaims a stale claim before draining it", () => {
    const fixture = queueFixture({
      status: "Claimed",
      claimedAt: new Date(-Duration.toMillis(Duration.minutes(30))),
    });

    return Effect.gen(function* () {
      const scheduling = yield* QueuedMessageScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduling.scheduleQueueDrain(CONVERSATION_ID);

      expect(fixture.updates[0]).toMatchObject({
        where: { id: ROW_ID, status: "Claimed" },
        data: { status: "Pending", claimId: null, claimedAt: null },
      });
      expect(yield* jobs.getScheduledJobs).toHaveLength(1);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("clears the generation request when the run dispatch fails", () => {
    const fixture = queueFixture({ runGenerationScheduleFails: true });

    return Effect.gen(function* () {
      const scheduling = yield* QueuedMessageScheduling;

      const exit = yield* Effect.exit(scheduling.scheduleQueueDrain(CONVERSATION_ID));

      expect(exit).toStrictEqual(
        Exit.fail(new AddJobError({ jobId: "run-generation", originalError: Option.none() })),
      );
      const requested = fixture.conversationUpdates[0] as {
        readonly data: { readonly generationRequestedAt: Date };
      };
      expect(fixture.conversationUpdates.at(-1)).toStrictEqual({
        where: {
          id: CONVERSATION_ID,
          ongoingStreamId: null,
          generationRequestedAt: requested.data.generationRequestedAt,
        },
        data: { generationRequestedAt: null, generationRequestedById: null },
      });
      expect(fixture.updates.at(-1)).toMatchObject({
        where: { id: ROW_ID, status: "Claimed" },
        data: { status: "Pending", claimId: null, claimedAt: null },
      });
      expect(fixture.placeholderDeletes).toHaveLength(2);
      expect(fixture.mutexUnlocks).toStrictEqual([expect.any(String)]);
    }).pipe(Effect.provide(fixture.layer));
  });
});

type RunGenerationJob = Extract<ScheduledJob, { readonly jobId: "run-generation" }>;

const integrationLayer = QueuedMessageSchedulerLive.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      createAllDbsLayer({ seed: true }),
      ServicesTestLayer,
      WorkerTestLayer,
      Layer.succeed(SearchSyncScheduler, { scheduleAssetSync: () => Effect.void } as never),
    ),
  ),
);

interface SeedDrainableOptions {
  readonly kind: AgentQueuedMessageKind;
  readonly priorEventSortPath?: string;
  readonly taskContinuationState?: AgentTaskContinuationState;
}

const seedDrainable = Effect.fn("test.seedDrainable")(function* ({
  kind,
  priorEventSortPath,
  taskContinuationState,
}: SeedDrainableOptions) {
  const db = yield* PrismaService;

  const conversationId = createId();
  const rowId = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Queue ordering",
      modelProvider: ModelProvider.OpenAICodex,
      modelId: DRAIN_MODEL_ID,
    },
  });

  yield* Effect.transposeMapOption(Option.fromNullable(priorEventSortPath), (sortPath) =>
    Effect.gen(function* () {
      const userMessageId = createId();

      yield* db.memberAgentConversationUserMessage.create({
        data: { id: userMessageId, conversationId, authorId: BRUNO_MEMBER_ID, content: DOC },
      });

      yield* db.memberAgentConversationEvent.create({
        data: { id: sortPath, conversationId, sortPath, userMessageId },
      });
    }),
  );

  yield* Effect.transposeMapOption(
    Option.fromNullable(taskContinuationState),
    (continuationState) =>
      db.memberAgentConversationTask.create({
        data: {
          id: createId(),
          conversationId,
          kind: "Command",
          description: "pnpm dev",
          state: "Running",
          initiatedByMemberId: BRUNO_MEMBER_ID,
          continuationState,
          continuationClaimId: continuationState === "Claimed" ? createId() : null,
          continuationClaimedAt: continuationState === "Claimed" ? new Date() : null,
          startedAt: new Date(),
        },
      }),
  );

  yield* db.memberAgentConversationQueuedMessage.create({
    data: {
      id: rowId,
      conversationId,
      authorId: BRUNO_MEMBER_ID,
      kind,
      status: "Pending",
      content: DOC,
      position: "a1",
    },
  });

  return { conversationId, rowId };
});

const drainToRunGeneration = Effect.fn("test.drainToRunGeneration")(function* (
  conversationId: string,
) {
  const scheduling = yield* QueuedMessageScheduling;
  const jobs = yield* BackgroundJobsTest;

  yield* scheduling.scheduleQueueDrain(conversationId);

  const scheduled = yield* jobs.getScheduledJobs;

  return yield* Effect.fromNullable(
    scheduled.find((job): job is RunGenerationJob => job.jobId === "run-generation"),
  );
});

const runUpsert = Effect.fn("test.runUpsert")(function* (payload: RunGenerationJob["payload"]) {
  return yield* upsertChatAndGetMessages({
    chatId: payload.chatId,
    streamId: payload.streamId,
    eventId: payload.eventId,
    assistantMessageId: payload.assistantMessageId,
    modelProvider: payload.modelProvider,
    modelId: payload.modelId,
    reasoningEffort: payload.reasoningEffort,
    newUiMessage: payload.newUiMessage,
    memberId: payload.memberId,
    organizationId: REINTERSECT_ORG_ID,
    userId: BRUNO_USER_ID,
  });
});

const conversationEvents = Effect.fn("test.conversationEvents")(function* (conversationId: string) {
  const db = yield* PrismaService;

  return yield* db.memberAgentConversationEvent.findMany({
    where: { conversationId },
    orderBy: { sortPath: "asc" },
    select: { sortPath: true, userMessageId: true, assistantMessageId: true },
  });
});

describe("QueuedMessageScheduler drain ordering", () => {
  it.live(
    "lands the queued user event ahead of its assistant placeholder",
    () =>
      Effect.gen(function* () {
        const { conversationId, rowId } = yield* seedDrainable({ kind: "Queued" });

        const job = yield* drainToRunGeneration(conversationId);
        const { uiMessages } = yield* runUpsert(job.payload);

        const [userEvent, assistantEvent] = yield* conversationEvents(conversationId);

        expect(userEvent.userMessageId).toBe(rowId);
        expect(assistantEvent.assistantMessageId).toBe(job.payload.assistantMessageId);
        expect(userEvent.sortPath < assistantEvent.sortPath).toBe(true);
        expect(uiMessages.at(-1)?.role).toBe("user");
      }).pipe(Effect.provide(integrationLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "keeps that order when the conversation already trails a future dated event",
    () =>
      Effect.gen(function* () {
        const nowMs = yield* Clock.currentTimeMillis;
        const priorEventSortPath = createUlid(nowMs + 60_000);
        const { conversationId, rowId } = yield* seedDrainable({
          kind: "Queued",
          priorEventSortPath,
        });

        const job = yield* drainToRunGeneration(conversationId);
        const { uiMessages } = yield* runUpsert(job.payload);

        const [priorEvent, userEvent, assistantEvent] = yield* conversationEvents(conversationId);

        expect(priorEvent.sortPath).toBe(priorEventSortPath);
        expect(userEvent.userMessageId).toBe(rowId);
        expect(assistantEvent.assistantMessageId).toBe(job.payload.assistantMessageId);
        expect(userEvent.sortPath < assistantEvent.sortPath).toBe(true);
        expect(uiMessages.at(-1)?.role).toBe("user");
      }).pipe(Effect.provide(integrationLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "clamps a steer's placeholder after the last user event without re-sending a message",
    () =>
      Effect.gen(function* () {
        const nowMs = yield* Clock.currentTimeMillis;
        const priorEventSortPath = createUlid(nowMs - 60_000);
        const { conversationId } = yield* seedDrainable({
          kind: "Steer",
          priorEventSortPath,
        });

        const job = yield* drainToRunGeneration(conversationId);

        expect(job.payload.eventId).toBeUndefined();
        expect(job.payload.newUiMessage).toBeUndefined();

        const [priorEvent, assistantEvent] = yield* conversationEvents(conversationId);

        expect(priorEvent.sortPath).toBe(priorEventSortPath);
        expect(assistantEvent.assistantMessageId).toBe(job.payload.assistantMessageId);
        expect(priorEvent.sortPath < assistantEvent.sortPath).toBe(true);
      }).pipe(Effect.provide(integrationLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "drains a steer the finished turn could not inject while a task is still running",
    () =>
      Effect.gen(function* () {
        const { conversationId, rowId } = yield* seedDrainable({
          kind: "Steer",
          taskContinuationState: "AwaitingCompletion",
        });

        const job = yield* drainToRunGeneration(conversationId);

        expect(job.payload.queuedMessageId).toBe(rowId);
      }).pipe(Effect.provide(integrationLayer)),
    { timeout: 60_000 },
  );

  it.live(
    "still lets a finished task's continuation go first",
    () =>
      Effect.gen(function* () {
        const { conversationId } = yield* seedDrainable({
          kind: "Steer",
          taskContinuationState: "Pending",
        });

        const exit = yield* Effect.exit(drainToRunGeneration(conversationId));

        expect(Exit.isFailure(exit)).toBe(true);
      }).pipe(Effect.provide(integrationLayer)),
    { timeout: 60_000 },
  );
});
