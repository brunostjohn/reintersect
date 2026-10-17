import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { MutexLockAlreadyHeldError } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Duration, Effect, Layer } from "effect";
import {
  CODING_CACHE_SAVE_DELAY,
  CODING_SANDBOX_STOP_DELAY,
} from "#exports/services/codingRuntime";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import {
  CodingRuntimeSchedulerLive,
  HARNESS_BACKUP_DELAY,
  scheduleHarnessBackup,
} from "./codingRuntimeScheduler";

const PrismaLayer = Layer.succeed(PrismaService, {
  memberAgentConversationCodingSandbox: {
    findUnique: () => Effect.succeed({ lifecycleRevision: 7 }),
    findFirst: ({ where }: { where: { conversationId: string } }) =>
      Effect.succeed(where.conversationId === "conversation-asleep" ? null : { id: "sandbox-1" }),
  },
} as unknown as PrismaService);
const Dependencies = Layer.merge(BackgroundJobsTestLayer, PrismaLayer);
const TestLayer = CodingRuntimeSchedulerLive.pipe(Layer.provideMerge(Dependencies));

interface ContinuationTaskOptions {
  readonly id: string;
  readonly continuationState?: string;
  readonly initiatedByMember?: {
    readonly id: string;
    readonly deactivated: boolean;
    readonly organizationId: string;
  } | null;
}

interface ContinuationFixtureOptions {
  readonly paused?: boolean;
  readonly queuePaused?: boolean;
  readonly locked?: boolean;
  readonly conversationDeletedAt?: Date | null;
  readonly tasks?: ReadonlyArray<ContinuationTaskOptions>;
}

const continuationTask = (task: ContinuationTaskOptions) => ({
  id: task.id,
  continuationState: task.continuationState ?? "Pending",
  continuationClaimedAt: null,
  finishedAt: new Date(0),
  repository: null,
  initiatedByMember:
    task.initiatedByMember === undefined
      ? { id: "member-2", deactivated: false, organizationId: "organization-1" }
      : task.initiatedByMember,
});

const continuationFixture = (options: ContinuationFixtureOptions = {}) => {
  const updates: Array<Record<string, unknown>> = [];
  const conversationUpdates: Array<Record<string, unknown>> = [];
  const tasks = (options.tasks ?? [{ id: "task-1" }]).map(continuationTask);
  const claimed = new Set<string>();
  const mutexCalls: Array<string> = [];
  const layer = CodingRuntimeSchedulerLive.pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        BackgroundJobsTestLayer,
        Layer.succeed(PrismaService, {
          memberAgentConversationTask: {
            findMany: ({ where }: { where: Record<string, unknown> }) =>
              Effect.succeed(
                where.continuationState === "Claimed"
                  ? tasks.filter(({ id }) => claimed.has(id))
                  : tasks.filter(({ id }) => !claimed.has(id)),
              ),
            updateMany: (request: Record<string, unknown>) =>
              Effect.sync(() => {
                updates.push(request);
                const where = request.where as Record<string, unknown>;
                const data = request.data as Record<string, unknown>;

                if (data.continuationState !== "Claimed") return { count: 1 };
                if (where.continuationState !== "Pending") return { count: 0 };

                for (const task of tasks) claimed.add(task.id);

                return { count: tasks.length };
              }),
          },
          memberAgentConversation: {
            findUnique: () =>
              Effect.succeed({
                id: "conversation-1",
                organizationId: "organization-1",
                conversationType: "claudeCode",
                modelProvider: "openai.responses",
                modelId: "gpt-5",
                reasoningEffort: "high",
                deletedAt: options.conversationDeletedAt ?? null,
                state: { queuePausedAt: options.queuePaused ? new Date(0) : null },
              }),
          },
          $queryRaw: () => Effect.succeed([{ created: 0 }]),
          memberAgentConversationState: {
            updateMany: (request: Record<string, unknown>) =>
              Effect.sync(() => {
                conversationUpdates.push(request);

                return { count: 1 };
              }),
          },
        } as unknown as PrismaService),
        Layer.succeed(RedisClientService, {
          get: () => Effect.succeed(options.paused ? "maintenance" : null),
          synchronizedMutex: (id: string) => {
            mutexCalls.push(id);

            return {
              unsafeLock:
                options.locked === true
                  ? Effect.fail(
                      new MutexLockAlreadyHeldError({
                        id: "conversation-1",
                        message: "held",
                      }),
                    )
                  : Effect.void,
              passLock: () => Effect.void,
              unlock: Effect.void,
            };
          },
        } as unknown as RedisClientService),
      ),
    ),
  );

  return { conversationUpdates, mutexCalls, updates, layer };
};

describe("CodingRuntimeScheduler", () => {
  it.effect("schedules a revision-fenced stop exactly thirty minutes after the turn", () =>
    Effect.gen(function* () {
      const scheduler = yield* CodingRuntimeScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduler.scheduleSandboxStop("conversation-1");

      expect(yield* jobs.getScheduledJobs).toStrictEqual([
        {
          jobId: "stop-coding-sandbox",
          payload: { conversationId: "conversation-1", lifecycleRevision: 7 },
          idempotencyKey: "conversation-1-7",
          options: {
            delay: Duration.toMillis(CODING_SANDBOX_STOP_DELAY),
            attempts: 3,
            backoff: { type: "exponential", delay: 1000 },
          },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("captures the review snapshot after a turn only while the sandbox runs", () =>
    Effect.gen(function* () {
      const scheduler = yield* CodingRuntimeScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduler.scheduleReviewSnapshot("conversation-1");
      yield* scheduler.scheduleReviewSnapshot("conversation-asleep");

      expect(yield* jobs.getScheduledJobs).toStrictEqual([
        {
          jobId: "capture-coding-review-snapshot",
          payload: { conversationId: "conversation-1" },
          idempotencyKey: "conversation-1-0",
          options: { attempts: 2, backoff: { type: "exponential", delay: 1000 } },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("debounces the cache save five minutes past the latest turn", () =>
    Effect.gen(function* () {
      const scheduler = yield* CodingRuntimeScheduling;
      const jobs = yield* BackgroundJobsTest;

      const payload = {
        conversationId: "conversation-1",
        memberId: "member-1",
        orgId: "organization-1",
        userId: "user-1",
      };

      yield* scheduler.scheduleCacheSave(payload);

      const delay = Duration.toMillis(CODING_CACHE_SAVE_DELAY);

      expect(yield* jobs.getScheduledJobs).toStrictEqual([
        {
          jobId: "save-coding-caches",
          payload,
          idempotencyKey: "conversation-1-0",
          options: {
            delay,
            deduplication: {
              id: "save-coding-caches-conversation-1",
              ttl: delay,
              replace: true,
              extend: true,
            },
            attempts: 3,
            backoff: { type: "exponential", delay: 1000 },
          },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("schedules a harness backup for every turn under an id derived from the turn", () =>
    Effect.gen(function* () {
      const jobs = yield* BackgroundJobsTest;

      yield* scheduleHarnessBackup({ conversationId: "conversation-1", turnId: "stream-1" });
      yield* scheduleHarnessBackup({ conversationId: "conversation-1", turnId: "stream-2" });

      const options = {
        delay: Duration.toMillis(HARNESS_BACKUP_DELAY),
        attempts: 3,
        backoff: { type: "exponential", delay: 1000 },
      };

      expect(yield* jobs.getScheduledJobs).toStrictEqual([
        {
          jobId: "backup-harness-session",
          payload: { conversationId: "conversation-1" },
          idempotencyKey: "conversation-1-stream-1",
          options,
        },
        {
          jobId: "backup-harness-session",
          payload: { conversationId: "conversation-1" },
          idempotencyKey: "conversation-1-stream-2",
          options,
        },
      ]);
    }).pipe(Effect.provide(BackgroundJobsTestLayer)),
  );

  it.effect("claims every pending task into one generation stamped with the agent kind", () => {
    const fixture = continuationFixture({
      tasks: [{ id: "task-1" }, { id: "task-2" }, { id: "task-3" }],
    });

    return Effect.gen(function* () {
      const scheduler = yield* CodingRuntimeScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduler.scheduleContinuations("conversation-1");

      const scheduled = yield* jobs.getScheduledJobs;
      expect(scheduled).toHaveLength(1);
      expect(scheduled[0]).toMatchObject({
        jobId: "run-generation",
        payload: {
          chatId: "conversation-1",
          continuationTaskIds: ["task-1", "task-2", "task-3"],
          continuationRequestedAt: new Date(0),
          memberId: "member-2",
          conversationType: "claudeCode",
          modelProvider: "openai.responses",
          modelId: "gpt-5",
          reasoningEffort: "high",
        },
      });
      expect(fixture.conversationUpdates).toStrictEqual([
        {
          where: { id: "conversation-1" },
          data: { generationRequestedAt: new Date(0), generationRequestedById: "member-2" },
        },
      ]);
      const payload = scheduled[0]?.payload as { streamId: string };
      expect(scheduled[0]?.idempotencyKey).toBe(
        `task-continuation-conversation-1-${payload.streamId}`,
      );
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect(
    "disables pending continuations of a deleted conversation instead of scheduling",
    () => {
      const fixture = continuationFixture({ conversationDeletedAt: new Date(0) });

      return Effect.gen(function* () {
        const scheduler = yield* CodingRuntimeScheduling;
        const jobs = yield* BackgroundJobsTest;

        yield* scheduler.scheduleContinuations("conversation-1");

        expect(fixture.updates).toStrictEqual([
          {
            where: { conversationId: "conversation-1", continuationState: "Pending" },
            data: { continuationState: "Disabled" },
          },
        ]);
        expect(yield* jobs.getScheduledJobs).toHaveLength(0);
      }).pipe(Effect.provide(fixture.layer));
    },
  );

  it.effect("disables a continuation whose initiator can no longer start a turn", () => {
    const fixture = continuationFixture({
      tasks: [
        {
          id: "task-1",
          initiatedByMember: {
            id: "member-2",
            deactivated: true,
            organizationId: "organization-1",
          },
        },
      ],
    });

    return Effect.gen(function* () {
      const scheduler = yield* CodingRuntimeScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduler.scheduleContinuations("conversation-1");

      expect(fixture.updates).toContainEqual({
        where: {
          id: { in: ["task-1"] },
          continuationState: { in: ["AwaitingCompletion", "Pending", "Claimed"] },
        },
        data: { continuationState: "Disabled" },
      });
      expect(yield* jobs.getScheduledJobs).toHaveLength(0);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("does not re-arm a watch when the conversation mutex is held", () => {
    const fixture = continuationFixture({ locked: true });

    return Effect.gen(function* () {
      const scheduler = yield* CodingRuntimeScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduler.scheduleContinuations("conversation-1");

      expect(yield* jobs.getScheduledJobs).toHaveLength(0);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("reclaims stale claims before claiming pending continuations", () => {
    const fixture = continuationFixture();

    return Effect.gen(function* () {
      const scheduler = yield* CodingRuntimeScheduling;

      yield* scheduler.scheduleContinuations("conversation-1");

      expect(fixture.updates[0]).toMatchObject({
        where: { conversationId: "conversation-1", continuationState: "Claimed" },
        data: {
          continuationState: "Pending",
          continuationClaimId: null,
          continuationClaimedAt: null,
        },
      });
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("leaves automatic continuations pending while agent acceptance is paused", () => {
    const fixture = continuationFixture({ paused: true });

    return Effect.gen(function* () {
      const scheduler = yield* CodingRuntimeScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduler.scheduleContinuations("conversation-1");

      expect(fixture.updates).toHaveLength(0);
      expect(yield* jobs.getScheduledJobs).toHaveLength(0);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("does nothing while the queue is paused", () => {
    const fixture = continuationFixture({ queuePaused: true });

    return Effect.gen(function* () {
      const scheduler = yield* CodingRuntimeScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduler.scheduleContinuations("conversation-1");

      expect(fixture.updates).toHaveLength(0);
      expect(fixture.conversationUpdates).toHaveLength(0);
      expect(fixture.mutexCalls).toHaveLength(0);
      expect(yield* jobs.getScheduledJobs).toHaveLength(0);
    }).pipe(Effect.provide(fixture.layer));
  });
});
