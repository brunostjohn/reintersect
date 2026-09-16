import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services";
import { Duration, Effect, Layer } from "effect";
import {
  CODING_CACHE_SAVE_DELAY,
  CODING_SANDBOX_STOP_DELAY,
} from "#exports/services/codingRuntime";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { CodingRuntimeSchedulerLive } from "./codingRuntimeScheduler";

const PrismaLayer = Layer.succeed(PrismaService, {
  memberAgentConversationCodingSandbox: {
    findUnique: () => Effect.succeed({ lifecycleRevision: 7 }),
  },
} as unknown as PrismaService);
const Dependencies = Layer.merge(BackgroundJobsTestLayer, PrismaLayer);
const TestLayer = CodingRuntimeSchedulerLive.pipe(Layer.provideMerge(Dependencies));

interface ContinuationRowOptions {
  readonly paused?: boolean;
  readonly continuationState?: string;
  readonly continuationClaimedAt?: Date | null;
  readonly conversationDeletedAt?: Date | null;
}

const continuationFixture = (options: ContinuationRowOptions = {}) => {
  const updates: Array<Record<string, unknown>> = [];
  const layer = CodingRuntimeSchedulerLive.pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        BackgroundJobsTestLayer,
        Layer.succeed(PrismaService, {
          memberAgentConversationCodingCommand: {
            findUnique: () =>
              Effect.succeed({
                continuationState: options.continuationState ?? "Pending",
                continuationClaimedAt: options.continuationClaimedAt ?? null,
                watchAttempts: 0,
                initiatedByMember: {
                  id: "member-2",
                  deactivated: false,
                  organizationId: "organization-1",
                },
                sandbox: {
                  conversation: {
                    id: "conversation-1",
                    organizationId: "organization-1",
                    modelProvider: "openai.responses",
                    modelId: "gpt-5",
                    reasoningEffort: "high",
                    deletedAt: options.conversationDeletedAt ?? null,
                  },
                },
              }),
            findFirst: () => Effect.succeed({ id: "command-1" }),
            updateMany: (args: Record<string, unknown>) => {
              updates.push(args);

              return Effect.succeed({ count: 1 });
            },
            findUniqueOrThrow: () =>
              Effect.succeed({
                id: "command-1",
                sandbox: { conversationId: "conversation-1" },
              }),
          },
          memberAgentConversation: {
            update: () => Effect.succeed({}),
          },
        } as unknown as PrismaService),
        Layer.succeed(RedisClientService, {
          get: () => Effect.succeed(options.paused ? "maintenance" : null),
          synchronizedMutex: () => ({
            unsafeLock: Effect.void,
            passLock: () => Effect.void,
            unlock: Effect.void,
          }),
        } as unknown as RedisClientService),
      ),
    ),
  );

  return { updates, layer };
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

  it.effect("schedules one generation with a claim-scoped idempotency key", () =>
    Effect.gen(function* () {
      const scheduler = yield* CodingRuntimeScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduler.scheduleContinuation("command-1");

      const scheduled = yield* jobs.getScheduledJobs;
      expect(scheduled).toHaveLength(1);
      expect(scheduled[0]).toMatchObject({
        jobId: "run-generation",
        payload: {
          chatId: "conversation-1",
          continuationCommandId: "command-1",
          memberId: "member-2",
          modelProvider: "openai.responses",
          modelId: "gpt-5",
          reasoningEffort: "high",
        },
      });
      const payload = scheduled[0]?.payload as { streamId: string };
      expect(scheduled[0]?.idempotencyKey).toBe(
        `coding-continuation-command-1-${payload.streamId}`,
      );
    }).pipe(Effect.provide(continuationFixture().layer)),
  );

  it.effect("reschedules a released claim under a fresh idempotency key", () =>
    Effect.gen(function* () {
      const scheduler = yield* CodingRuntimeScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduler.scheduleContinuation("command-1");
      yield* scheduler.scheduleContinuation("command-1");

      const scheduled = yield* jobs.getScheduledJobs;
      expect(scheduled).toHaveLength(2);
      const [first, second] = scheduled.map(({ idempotencyKey }) => idempotencyKey);
      expect(first).toContain("coding-continuation-command-1-");
      expect(second).toContain("coding-continuation-command-1-");
      expect(first).not.toBe(second);
    }).pipe(Effect.provide(continuationFixture().layer)),
  );

  it.effect("disables the continuation of a deleted conversation instead of scheduling", () => {
    const fixture = continuationFixture({ conversationDeletedAt: new Date(0) });

    return Effect.gen(function* () {
      const scheduler = yield* CodingRuntimeScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduler.scheduleContinuation("command-1");

      expect(fixture.updates).toStrictEqual([
        {
          where: { id: "command-1", continuationState: "Pending" },
          data: { continuationState: "Disabled" },
        },
      ]);
      expect(yield* jobs.getScheduledJobs).toHaveLength(0);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("reclaims a stale claimed continuation before scheduling", () => {
    const fixture = continuationFixture({
      continuationState: "Claimed",
      continuationClaimedAt: new Date(-Duration.toMillis(Duration.minutes(30))),
    });

    return Effect.gen(function* () {
      const scheduler = yield* CodingRuntimeScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduler.scheduleContinuation("command-1");

      const reclaim = fixture.updates.find(
        (update) =>
          (update.where as { continuationState?: string }).continuationState === "Claimed",
      );
      expect(reclaim).toMatchObject({
        data: {
          continuationState: "Pending",
          continuationClaimId: null,
          continuationClaimedAt: null,
        },
      });
      expect(yield* jobs.getScheduledJobs).toHaveLength(1);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("leaves a fresh claim alone", () => {
    const fixture = continuationFixture({
      continuationState: "Claimed",
      continuationClaimedAt: new Date(0),
    });

    return Effect.gen(function* () {
      const scheduler = yield* CodingRuntimeScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduler.scheduleContinuation("command-1");

      expect(fixture.updates).toHaveLength(0);
      expect(yield* jobs.getScheduledJobs).toHaveLength(0);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("picks up stale claims when scheduling pending continuations", () => {
    const fixture = continuationFixture({
      continuationState: "Claimed",
      continuationClaimedAt: new Date(-Duration.toMillis(Duration.minutes(30))),
    });

    return Effect.gen(function* () {
      const scheduler = yield* CodingRuntimeScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduler.schedulePendingContinuations("conversation-1");

      expect(yield* jobs.getScheduledJobs).toHaveLength(1);
    }).pipe(Effect.provide(fixture.layer));
  });
  it.effect("leaves automatic continuations pending while agent acceptance is paused", () => {
    const fixture = continuationFixture({ paused: true });

    return Effect.gen(function* () {
      const scheduler = yield* CodingRuntimeScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduler.scheduleContinuation("command-1");

      expect(fixture.updates).toHaveLength(0);
      expect(yield* jobs.getScheduledJobs).toHaveLength(0);
    }).pipe(Effect.provide(fixture.layer));
  });
});
