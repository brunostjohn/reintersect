import type { AgentCodingCommandState } from "@reintersect/database";
import type { ScheduleHarnessBackupOptions } from "#services/harnessBackupScheduling";
import { PrismaService } from "@reintersect/database";
import { Clock, Duration, Effect, Layer, Option } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  CODING_CACHE_SAVE_DELAY,
  CODING_SANDBOX_STOP_DELAY,
} from "#exports/services/codingRuntime";
import { makeScheduleContinuations } from "#services/codingRuntimeContinuations";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { HarnessBackupScheduling } from "#services/harnessBackupScheduling";

const ACTIVE_COMMAND_STATES: AgentCodingCommandState[] = ["Queued", "Running"];

export const HARNESS_BACKUP_DELAY = Duration.minutes(1);

export const scheduleHarnessBackup = Effect.fn("codingRuntime.scheduleHarnessBackup")(function* ({
  conversationId,
  turnId,
}: ScheduleHarnessBackupOptions) {
  const schedule = yield* BackgroundJobs;

  yield* schedule("backup-harness-session", {
    payload: { conversationId },
    idempotencyKey: `${conversationId}-${turnId}`,
    delay: Duration.toMillis(HARNESS_BACKUP_DELAY),
    attempts: 3,
    backoff: { type: "exponential", delay: 1000 },
  });
});

export const HarnessBackupSchedulerLive = Layer.effect(
  HarnessBackupScheduling,
  Effect.gen(function* () {
    const backgroundJobs = yield* BackgroundJobs;

    return {
      scheduleBackup: (options: ScheduleHarnessBackupOptions) =>
        scheduleHarnessBackup(options).pipe(Effect.provideService(BackgroundJobs, backgroundJobs)),
    };
  }),
);

export const CodingRuntimeSchedulerLive = Layer.effect(
  CodingRuntimeScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    const scheduleCommandWatch = Effect.fn("codingRuntime.scheduleCommandWatch")(function* (
      commandId: string,
      attempt: number,
      delay = Duration.zero,
    ) {
      yield* schedule("watch-coding-command", {
        payload: { commandId },
        idempotencyKey: `${commandId}-${attempt}`,
        delay: Duration.toMillis(delay),
        attempts: 8,
        backoff: { type: "exponential", delay: 1000 },
      });
    });

    return {
      deferSandboxStop: Effect.fn("codingRuntime.deferSandboxStop")(function* (options) {
        const now = yield* Clock.currentTimeMillis;
        yield* schedule("stop-coding-sandbox", {
          payload: {
            conversationId: options.conversationId,
            lifecycleRevision: options.lifecycleRevision,
          },
          idempotencyKey: `${options.conversationId}-${options.lifecycleRevision}-${options.deadline}`,
          delay: Math.max(0, options.deadline - now),
          attempts: 3,
          backoff: { type: "exponential", delay: 1000 },
        });
      }),
      scheduleCommandWatch,
      scheduleSandboxStop: Effect.fn("codingRuntime.scheduleSandboxStop")(function* (
        conversationId: string,
      ) {
        const db = yield* PrismaService;

        const sandbox = yield* db.memberAgentConversationCodingSandbox
          .findUnique({ where: { conversationId }, select: { lifecycleRevision: true } })
          .pipe(Effect.map(Option.fromNullable));

        if (Option.isNone(sandbox)) return;

        yield* schedule("stop-coding-sandbox", {
          payload: { conversationId, lifecycleRevision: sandbox.value.lifecycleRevision },
          idempotencyKey: `${conversationId}-${sandbox.value.lifecycleRevision}`,
          delay: Duration.toMillis(CODING_SANDBOX_STOP_DELAY),
          attempts: 3,
          backoff: { type: "exponential", delay: 1000 },
        });
      }),
      scheduleReviewSnapshot: Effect.fn("codingRuntime.scheduleReviewSnapshot")(function* (
        conversationId: string,
      ) {
        const db = yield* PrismaService;

        const now = yield* Clock.currentTimeMillis;
        const sandbox = yield* db.memberAgentConversationCodingSandbox
          .findFirst({ where: { conversationId, state: "Running" }, select: { id: true } })
          .pipe(Effect.map(Option.fromNullable));

        if (Option.isNone(sandbox)) return;

        yield* schedule("capture-coding-review-snapshot", {
          payload: { conversationId },
          idempotencyKey: `${conversationId}-${now}`,
          attempts: 2,
          backoff: { type: "exponential", delay: 1000 },
        });
      }),
      scheduleCacheSave: Effect.fn("codingRuntime.scheduleCacheSave")(function* (options) {
        const now = yield* Clock.currentTimeMillis;
        const delay = Duration.toMillis(CODING_CACHE_SAVE_DELAY);

        yield* schedule("save-coding-caches", {
          payload: options,
          idempotencyKey: `${options.conversationId}-${now}`,
          delay,
          deduplication: {
            id: `save-coding-caches-${options.conversationId}`,
            ttl: delay,
            replace: true,
            extend: true,
          },
          attempts: 3,
          backoff: { type: "exponential", delay: 1000 },
        });
      }),
      resumeCommandWatches: Effect.fn("codingRuntime.resumeCommandWatches")(function* (
        conversationId: string,
      ) {
        const db = yield* PrismaService;

        const commands = yield* db.memberAgentConversationCodingCommand.findMany({
          where: { state: { in: ACTIVE_COMMAND_STATES }, sandbox: { conversationId } },
          select: { id: true, watchAttempts: true },
        });

        yield* Effect.forEach(
          commands,
          ({ id, watchAttempts }) => scheduleCommandWatch(id, watchAttempts),
          { discard: true },
        );
      }),
      scheduleContinuations: makeScheduleContinuations(schedule),
      scheduleRepositorySetup: Effect.fn("codingRuntime.scheduleRepositorySetup")(
        function* (options) {
          yield* schedule("run-repository-setup", {
            payload: options,
            idempotencyKey: `repository-setup-${options.taskId}`,
            attempts: 3,
            backoff: { type: "exponential", delay: 1000 },
          });
        },
      ),
    };
  }),
);
