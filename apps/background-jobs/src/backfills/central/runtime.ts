import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Clock, Effect, Layer } from "effect";
import { captureBackfillCompletion } from "./completion";
import { discoverRun } from "./discovery";
import { failRun, finishRun, getRun } from "./persistence";
import { processItem, startItem } from "./processing";
import { findBackfill } from "./registry";
import { BackfillRunner } from "./scheduling";
import { RUN_TERMINAL_STATUSES } from "./types";

const advanceRun = Effect.fn("backfill.advance")(function* (runId: string) {
  const db = yield* PrismaService;

  const run = yield* getRun(runId);
  if ((RUN_TERMINAL_STATUSES as readonly string[]).includes(run.status) || run.status === "paused")
    return false;

  const definition = yield* findBackfill(run.definitionId);
  if (definition.version !== run.definitionVersion) {
    yield* db.backfillRun.update({
      where: { id: run.id },
      data: {
        errorCode: "definition_changed",
        errorMessage: "Definition changed. Start a new run.",
      },
    });
    yield* finishRun(run.id, "failed");
    return false;
  }

  const now = new Date(yield* Clock.currentTimeMillis);
  yield* db.backfillRun.updateMany({
    where: { id: run.id, status: "queued" },
    data: { status: "running", startedAt: run.startedAt ?? now },
  });
  yield* db.backfillRun.update({ where: { id: run.id }, data: { heartbeatAt: now } });

  const active = yield* db.backfillRunItem.findMany({
    where: { runId, status: { in: ["running", "waiting"] } },
    select: { id: true },
    orderBy: { id: "asc" },
  });
  yield* Effect.forEach(active, ({ id }) => processItem(id), {
    concurrency: definition.maxConcurrency,
    discard: true,
  });

  const current = yield* getRun(runId);
  const activeCount = yield* db.backfillRunItem.count({
    where: { runId, status: { in: ["running", "waiting"] } },
  });
  if (current.status === "pausing" || current.status === "cancelling") {
    if (activeCount > 0) return true;

    if (current.status === "pausing") {
      yield* db.backfillRun.updateMany({
        where: { id: runId, status: "pausing" },
        data: { status: "paused" },
      });
    } else {
      yield* db.backfillRunItem.updateMany({
        where: { runId, status: "pending" },
        data: { status: "cancelled", finishedAt: now },
      });
      yield* finishRun(runId, "cancelled");
    }
    return false;
  }
  if (current.status !== "running") return false;

  if (!current.discoveryComplete) {
    yield* discoverRun(current);
    return true;
  }

  const pending = yield* db.backfillRunItem.findMany({
    where: { runId, status: "pending" },
    orderBy: { id: "asc" },
    select: { id: true },
    take: Math.max(0, current.concurrency - activeCount),
  });
  if (pending.length > 0) {
    yield* Effect.forEach(pending, ({ id }) => startItem(runId, id), {
      concurrency: current.concurrency,
      discard: true,
    });
    return true;
  }
  if (activeCount > 0) return true;

  const failed = yield* db.backfillRunItem.count({ where: { runId, status: "failed" } });
  const finished = yield* finishRun(runId, failed > 0 ? "completed_with_errors" : "completed");
  if (finished) yield* captureBackfillCompletion(runId);
  return !finished;
});

export const runBackfill = Effect.fn("backfill.run")(function* (runId: string) {
  const redis = yield* RedisClientService;

  const mutex = redis.synchronizedMutex(`backfill-central:${runId}`);
  yield* Effect.scoped(
    Effect.gen(function* () {
      yield* mutex.awaitLock;

      yield* Effect.iterate(true, {
        while: (continues) => continues,
        body: () =>
          advanceRun(runId).pipe(
            Effect.tap((continues) => Effect.sleep("1 second").pipe(Effect.when(() => continues))),
          ),
      });
    }),
  );
});

export const BackfillRunnerLive = Layer.effect(
  BackfillRunner,
  Effect.gen(function* () {
    const runtime = yield* Effect.runtime<Effect.Effect.Context<ReturnType<typeof runBackfill>>>();

    return {
      run: (runId: string) => runBackfill(runId).pipe(Effect.provide(runtime)),
      fail: (runId: string) => failRun(runId).pipe(Effect.provide(runtime)),
    };
  }),
);
