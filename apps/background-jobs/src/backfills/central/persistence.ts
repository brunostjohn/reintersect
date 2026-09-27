import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Match, Option, Schema } from "effect";
import {
  BackfillCursorSchema,
  BackfillNotFound,
  BackfillScopeSchema,
  JsonObjectSchema,
} from "./types";

export const getRun = Effect.fn("backfill.getRun")(function* (id: string) {
  const db = yield* PrismaService;

  return yield* db.backfillRun.findUnique({ where: { id } }).pipe(
    Effect.map(Option.fromNullable),
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.fail(new BackfillNotFound({ message: "Run not found." })),
        onSome: Effect.succeed,
      }),
    ),
  );
});

export type StoredBackfillRun = Effect.Effect.Success<ReturnType<typeof getRun>>;

export const runContext = (run: StoredBackfillRun) =>
  Effect.all({
    scope: Schema.decodeUnknown(BackfillScopeSchema)(
      run.scopeKind === "all"
        ? { kind: "all" }
        : { kind: "workspaces", workspaceIds: run.workspaceIds },
    ),
    parameters: Schema.decodeUnknown(JsonObjectSchema)(run.parameters),
    cutoff: Effect.succeed(run.cutoff),
  });

export const runCursor = (run: StoredBackfillRun) =>
  Schema.decodeUnknown(Schema.NullOr(BackfillCursorSchema))(run.cursor);

export const finishRun = Effect.fn("backfill.finishRun")(function* (
  runId: string,
  status: "completed" | "completed_with_errors" | "cancelled" | "failed",
) {
  const db = yield* PrismaService;

  const finishedAt = new Date(yield* Clock.currentTimeMillis);
  const changed = yield* db.$transaction(
    Effect.gen(function* () {
      const transition = yield* db.backfillRun.updateMany({
        where: {
          id: runId,
          status: {
            in: Match.value(status).pipe(
              Match.when("cancelled", () => ["cancelling"]),
              Match.when("failed", () => ["queued", "running", "pausing", "cancelling"]),
              Match.orElse(() => ["running"]),
            ),
          },
        },
        data: { status, finishedAt, activeKey: null },
      });
      if (transition.count === 0) return false;

      yield* db.backfillRunEvent.create({ data: { runId, action: status, actor: "worker" } });
      return true;
    }),
  );
  return changed;
});

export const failRun = Effect.fn("backfill.fail")(function* (runId: string) {
  const db = yield* PrismaService;

  const finishedAt = new Date(yield* Clock.currentTimeMillis);
  yield* db.$transaction(
    Effect.gen(function* () {
      const changed = yield* db.backfillRun.updateMany({
        where: { id: runId, status: { in: ["running", "queued", "pausing", "cancelling"] } },
        data: {
          status: "failed",
          activeKey: null,
          finishedAt,
          errorCode: "worker_failure",
          errorMessage: "Worker failed. Inspect its trace before retrying.",
        },
      });
      if (changed.count === 0) return;

      yield* db.backfillRunItem.updateMany({
        where: { runId, status: { in: ["running", "waiting", "pending"] } },
        data: { status: "failed", finishedAt, errorCode: "worker_failure" },
      });
      yield* db.backfillRunEvent.create({ data: { runId, action: "failed", actor: "worker" } });
    }),
  );
});
