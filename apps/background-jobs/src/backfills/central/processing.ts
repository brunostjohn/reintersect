import { PrismaService } from "@reintersect/database";
import { Cause, Clock, Effect, Exit, Option, Ref, Schedule, Schema } from "effect";
import { getRun, runContext, type StoredBackfillRun } from "./persistence";
import { findBackfill } from "./registry";
import { BackfillItemFailed, BackfillTargetSchema, JsonObjectSchema } from "./types";

const errorTag = Schema.Struct({ _tag: Schema.String });

interface PersistItemFailureOptions<E> {
  readonly itemId: string;
  readonly cause: Cause.Cause<E>;
  readonly finishedAt: Date;
}

const persistItemFailure = Effect.fn("backfill.persistItemFailure")(function* <E>(
  options: PersistItemFailureOptions<E>,
) {
  const db = yield* PrismaService;

  if (Cause.isInterrupted(options.cause) || Option.isSome(Cause.dieOption(options.cause)))
    return yield* Effect.failCause(options.cause);

  const failure = Cause.failureOption(options.cause);
  const code = Option.match(failure, {
    onNone: () => "execution_failed",
    onSome: (error) =>
      Schema.is(BackfillItemFailed)(error)
        ? error.code
        : Schema.decodeUnknownOption(errorTag)(error).pipe(
            Option.map(({ _tag }) => _tag),
            Option.getOrElse(() => "execution_failed"),
          ),
  });

  if (
    [
      "PrismaConnectionError",
      "RedisError",
      "BackfillQueueUnavailable",
      "GetQueueError",
      "AddJobError",
    ].includes(code)
  )
    return yield* Effect.failCause(options.cause);

  yield* db.backfillRunItem.update({
    where: { id: options.itemId },
    data: {
      status: "failed",
      errorCode: code,
      errorMessage: "Record processing failed. Inspect the worker trace before retrying.",
      finishedAt: options.finishedAt,
    },
  });
});

export const processItem = Effect.fn("backfill.processItem")(function* (itemId: string) {
  const db = yield* PrismaService;

  const item = yield* db.backfillRunItem.findUniqueOrThrow({ where: { id: itemId } });
  if (item.status !== "running" && item.status !== "waiting") return;

  const run = yield* getRun(item.runId);
  const definition = yield* findBackfill(run.definitionId);
  const context = yield* runContext(run);
  const target = yield* Schema.decodeUnknown(BackfillTargetSchema)(item.target);
  const checkpoint = yield* Schema.decodeUnknown(Schema.NullOr(JsonObjectSchema))(item.checkpoint);
  const retries = yield* Ref.make(0);
  const outcome = yield* Effect.gen(function* () {
    const attempt = yield* Ref.getAndUpdate(retries, (count) => count + 1);

    if (attempt > 0) {
      yield* db.backfillRunItem.update({
        where: { id: item.id },
        data: { attempt: { increment: 1 } },
      });
    }
    return yield* definition.process({ ...context, target, checkpoint, itemId, runId: run.id });
  }).pipe(
    Effect.retry({
      schedule: Schedule.exponential("1 second").pipe(
        Schedule.jittered,
        Schedule.intersect(Schedule.recurs(2)),
      ),
      while: (error) => !Schema.is(BackfillItemFailed)(error),
    }),
    Effect.timeout("30 minutes"),
    Effect.exit,
  );
  const now = new Date(yield* Clock.currentTimeMillis);

  if (Exit.isFailure(outcome)) {
    yield* persistItemFailure({ itemId, cause: outcome.cause, finishedAt: now });
    return;
  }

  const result = outcome.value;
  if (result.status === "pending") {
    const timedOut =
      item.startedAt !== null && now.getTime() - item.startedAt.getTime() >= 86_400_000;
    yield* db.backfillRunItem.update({
      where: { id: item.id },
      data: {
        checkpoint: result.checkpoint,
        status: timedOut ? "failed" : "waiting",
        errorCode: timedOut ? "processing_timeout" : null,
        finishedAt: timedOut ? now : null,
      },
    });
    return;
  }

  yield* db.backfillRunItem.update({
    where: { id: item.id },
    data: {
      status: result.status,
      finishedAt: now,
      errorCode: result.status === "skipped" ? result.reason : null,
      metrics: result.status === "succeeded" ? result.metrics : undefined,
    },
  });
});

const admitItem = Effect.fn("backfill.admitItem")(function* (
  run: StoredBackfillRun,
  itemId: string,
) {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);
  if (run.status !== "running") return "stopped" as const;
  if (run.nextAdmissionAt !== null && run.nextAdmissionAt > now) return "waiting" as const;

  return yield* db.$transaction(
    Effect.gen(function* () {
      const changed = yield* db.backfillRun.updateMany({
        where: {
          id: run.id,
          status: "running",
          nextAdmissionAt: run.nextAdmissionAt,
          concurrency: run.concurrency,
          itemsPerMinute: run.itemsPerMinute,
        },
        data: { nextAdmissionAt: run.nextAdmissionAt },
      });
      if (changed.count !== 1) return "waiting" as const;

      const active = yield* db.backfillRunItem.count({
        where: { runId: run.id, status: { in: ["running", "waiting"] } },
      });
      if (active >= run.concurrency) return "stopped" as const;

      const admitted = yield* db.backfillRunItem.updateMany({
        where: { id: itemId, runId: run.id, status: "pending" },
        data: { status: "running", startedAt: now, attempt: { increment: 1 } },
      });
      if (admitted.count !== 1) return "stopped" as const;

      yield* db.backfillRun.update({
        where: { id: run.id },
        data: { nextAdmissionAt: new Date(now.getTime() + Math.ceil(60_000 / run.itemsPerMinute)) },
      });
      return "admitted" as const;
    }),
  );
});

export const startItem = Effect.fn("backfill.startItem")(function* (runId: string, itemId: string) {
  const admission = yield* Effect.iterate("waiting" as "waiting" | "stopped" | "admitted", {
    while: (state) => state === "waiting",
    body: () =>
      getRun(runId).pipe(
        Effect.flatMap((run) => admitItem(run, itemId)),
        Effect.tap((state) =>
          Effect.sleep("1 second").pipe(Effect.when(() => state === "waiting")),
        ),
      ),
  });

  if (admission === "admitted") yield* processItem(itemId);
});
