import type { MemberAgentConversationCodingSandbox } from "@reintersect/database";
import { Buffer } from "node:buffer";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Duration, Effect, Option, Schema } from "effect";
import { markHarnessTasksLost } from "#ai/harness/activity/index";
import { SANDBOX_STOPPED_SUMMARY } from "#exports/services/agentTasks";
import { CLEARED_SANDBOX_LEASES, CODING_SANDBOX_STOP_DELAY } from "#exports/services/codingRuntime";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { createJob } from "#lib/jobs/index";
import { CodingReviewSnapshots } from "#services/codingReviewSnapshots";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { HarnessSessions } from "#services/harnessSessions";

const IDLE_TIMEOUT_MESSAGE =
  "Stopped after 30 minutes without an agent turn, authorized preview activity, or terminal activity.\n";
const COMMAND_TIMEOUT_TASK_SUMMARY = "Timed out when the idle sandbox stopped.";
const REVIEW_SNAPSHOT_TIME_LIMIT = Duration.seconds(20);

const codingSandboxStopDeadline = (
  sandbox: Pick<
    MemberAgentConversationCodingSandbox,
    "lastTurnAt" | "previewIdleUntil" | "terminalIdleUntil"
  >,
) =>
  Math.max(
    sandbox.lastTurnAt.getTime() + Duration.toMillis(CODING_SANDBOX_STOP_DELAY),
    sandbox.previewIdleUntil?.getTime() ?? 0,
    sandbox.terminalIdleUntil?.getTime() ?? 0,
  );

const deferCodingSandboxStop = Effect.fn("codingPreview.deferSandboxStop")(function* (
  sandbox: MemberAgentConversationCodingSandbox,
) {
  const schedule = yield* CodingRuntimeScheduling;
  const now = yield* Clock.currentTimeMillis;

  const deadline = Math.max(codingSandboxStopDeadline(sandbox), now + 1000);

  yield* schedule.deferSandboxStop({
    conversationId: sandbox.conversationId,
    lifecycleRevision: sandbox.lifecycleRevision,
    deadline,
  });
});

export const StopCodingSandbox = createJob({
  id: "stop-coding-sandbox",
  payload: Schema.Struct({
    conversationId: Schema.String,
    lifecycleRevision: Schema.Int,
  }),
  run: Effect.fn("jobs.stopCodingSandbox")(function* ({ conversationId, lifecycleRevision }) {
    const db = yield* PrismaService;
    const redis = yield* RedisClientService;
    const runtime = yield* CodingSandboxRuntime;
    const harnessSessions = yield* HarnessSessions;
    const reviewSnapshots = yield* CodingReviewSnapshots;

    const mutex = redis.synchronizedMutex(conversationId);
    const locked = yield* mutex.unsafeLock.pipe(
      Effect.as(true),
      Effect.catchTag("MutexLockAlreadyHeldError", () => Effect.succeed(false)),
    );

    if (!locked) return;

    yield* Effect.addFinalizer(() => Effect.ignore(mutex.unlock));

    const sandbox = yield* db.memberAgentConversationCodingSandbox
      .findFirst({
        where: {
          conversationId,
          lifecycleRevision,
          state: { in: ["Running", "Stopping"] },
        },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(sandbox)) return;

    const now = yield* Clock.currentTimeMillis;
    if (sandbox.value.state === "Running") {
      if (codingSandboxStopDeadline(sandbox.value) > now) {
        yield* deferCodingSandboxStop(sandbox.value);
        return;
      }
      const claimed = yield* db.memberAgentConversationCodingSandbox.updateMany({
        where: {
          id: sandbox.value.id,
          lifecycleRevision,
          state: "Running",
          AND: [
            { OR: [{ previewIdleUntil: null }, { previewIdleUntil: { lte: new Date(now) } }] },
            { OR: [{ terminalIdleUntil: null }, { terminalIdleUntil: { lte: new Date(now) } }] },
          ],
        },
        data: { state: "Stopping" },
      });
      if (claimed.count === 0) {
        const renewed = yield* db.memberAgentConversationCodingSandbox.findFirst({
          where: { id: sandbox.value.id, lifecycleRevision, state: "Running" },
        });
        if (renewed !== null) yield* deferCodingSandboxStop(renewed);
        return;
      }
    }
    yield* db.memberAgentConversationCodingPreview.updateMany({
      where: { sandboxId: sandbox.value.id, state: { in: ["Active", "WaitingForServer"] } },
      data: { state: "Unavailable" },
    });

    const commands = yield* db.memberAgentConversationCodingCommand.findMany({
      where: { sandboxId: sandbox.value.id, state: { in: ["Queued", "Running"] } },
      select: { id: true, vercelCommandId: true },
    });
    yield* db.memberAgentConversationTask.updateMany({
      where: {
        conversationId,
        state: "Running",
        continuationState: { in: ["AwaitingCompletion", "Pending", "Claimed"] },
      },
      data: { continuationState: "Disabled" },
    });
    yield* Effect.forEach(
      commands,
      ({ id, vercelCommandId }) =>
        runtime
          .stopCommand({
            sandboxName: sandbox.value.vercelSandboxName,
            commandId: vercelCommandId,
          })
          .pipe(
            Effect.catchAll(() =>
              Effect.logWarning("Failed to stop an idle coding command").pipe(
                Effect.annotateLogs({ commandId: id }),
              ),
            ),
          ),
      { concurrency: 4, discard: true },
    );
    const finishedAt = new Date(yield* Clock.currentTimeMillis);

    yield* db.$transaction(
      Effect.forEach(
        commands,
        ({ id }) =>
          Effect.gen(function* () {
            const transitioned = yield* db.memberAgentConversationCodingCommand.updateMany({
              where: { id, state: { in: ["Queued", "Running"] } },
              data: {
                state: "TimedOut",
                finishedAt,
                nextWatchAt: null,
                outputCursor: { increment: Buffer.byteLength(IDLE_TIMEOUT_MESSAGE) },
              },
            });

            if (transitioned.count === 0) return;

            const command = yield* db.memberAgentConversationCodingCommand.findUniqueOrThrow({
              where: { id },
              select: { outputCursor: true },
            });

            yield* db.memberAgentConversationCodingCommandOutputChunk
              .create({
                data: {
                  commandId: id,
                  cursor: command.outputCursor,
                  stream: "Stderr",
                  content: IDLE_TIMEOUT_MESSAGE,
                },
              })
              .pipe(Effect.asVoid);
            yield* db.memberAgentConversationCodingCommandEnvironment
              .deleteMany({ where: { commandId: id } })
              .pipe(Effect.asVoid);
            yield* db.memberAgentConversationTask
              .updateMany({
                where: { commandId: id, state: "Running" },
                data: { state: "Failed", finishedAt, summary: COMMAND_TIMEOUT_TASK_SUMMARY },
              })
              .pipe(Effect.asVoid);
          }),
        { discard: true },
      ),
    );
    yield* db.memberAgentConversationTask.updateMany({
      where: { conversationId, kind: "RepositorySetup", state: "Running" },
      data: { state: "Cancelled", finishedAt, summary: SANDBOX_STOPPED_SUMMARY },
    });
    yield* markHarnessTasksLost(conversationId);

    yield* reviewSnapshots.capture(conversationId).pipe(
      Effect.timeout(REVIEW_SNAPSHOT_TIME_LIMIT),
      logAndIgnoreFailure({
        label: "Failed to keep the review snapshot of a stopping sandbox",
        context: { conversationId },
      }),
      Effect.withSpan("jobs.stopCodingSandbox.captureReviewSnapshot"),
    );
    yield* harnessSessions.revokeRecallToken(conversationId).pipe(
      logAndIgnoreFailure({
        label: "Failed to revoke the recall token of a stopping sandbox",
        context: { conversationId },
      }),
      Effect.withSpan("jobs.stopCodingSandbox.revokeRecallToken"),
    );
    yield* runtime.stopSandbox(sandbox.value.vercelSandboxName);
    yield* db.memberAgentConversationCodingSandbox.updateMany({
      where: { id: sandbox.value.id, lifecycleRevision, state: "Stopping" },
      data: { state: "Stopped", ...CLEARED_SANDBOX_LEASES },
    });
  }, Effect.scoped),
});
