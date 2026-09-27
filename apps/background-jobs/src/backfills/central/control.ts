import { PrismaService } from "@reintersect/database";
import { Effect, Schema } from "effect";
import { getRun, runContext } from "./persistence";
import { findBackfill } from "./registry";
import { BackfillScheduling } from "./scheduling";
import { ControlBackfillSchema } from "./schemas";
import { startBackfill } from "./start";
import {
  BackfillConflict,
  BackfillInvalidRequest,
  BackfillVersionMismatch,
  RUN_TERMINAL_STATUSES,
} from "./types";

export const availableActions = (status: string, mode: string) => {
  if (status === "paused") return ["resume", "cancel", "update_limits"];
  if (status === "queued" || status === "running") return ["pause", "cancel", "update_limits"];
  if (status === "pausing") return ["cancel", "update_limits"];
  if (mode === "execute" && (status === "completed_with_errors" || status === "failed"))
    return ["retry_failed"];
  return [];
};

interface ControlOptions {
  readonly request: unknown;
  readonly actor: string;
}

export const controlBackfill = Effect.fn("backfill.control")(function* (input: ControlOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* BackfillScheduling;

  const request = yield* Schema.decodeUnknown(ControlBackfillSchema, { onExcessProperty: "error" })(
    input.request,
  ).pipe(
    Effect.catchTag(
      "ParseError",
      () => new BackfillInvalidRequest({ message: "Invalid control request." }),
    ),
  );
  const run = yield* getRun(request.runId);
  const definition = yield* findBackfill(run.definitionId);

  if (request.action !== "cancel" && definition.version !== run.definitionVersion) {
    return yield* new BackfillVersionMismatch({
      message: "This definition changed. Start a new run.",
    });
  }
  if (!availableActions(run.status, run.mode).includes(request.action)) {
    return yield* new BackfillConflict({
      message: "This action is unavailable in the current run state.",
      runId: run.id,
    });
  }

  if (request.action === "retry_failed") {
    if (!request.requestId)
      return yield* new BackfillInvalidRequest({ message: "Retry requires a request ID." });

    const failed = yield* db.backfillRunItem.count({ where: { runId: run.id, status: "failed" } });
    if (failed === 0)
      return yield* new BackfillConflict({
        message: "This run has no failed records.",
        runId: run.id,
      });

    const context = yield* runContext(run);
    return yield* startBackfill({
      actor: input.actor,
      retryOfId: run.id,
      cutoff: run.cutoff,
      request: {
        backfillId: run.definitionId,
        mode: "execute",
        scope: context.scope,
        parameters: context.parameters,
        requestId: request.requestId,
        limits: { concurrency: run.concurrency, itemsPerMinute: run.itemsPerMinute },
      },
    });
  }

  if (
    request.action === "update_limits" &&
    (!request.limits || request.limits.concurrency > definition.maxConcurrency)
  ) {
    return yield* new BackfillInvalidRequest({
      message: "Supply limits within this backfill's bounds.",
    });
  }

  const status = {
    pause: "pausing",
    resume: "queued",
    cancel: "cancelling",
    update_limits: run.status,
  }[request.action];
  const updated = yield* db.$transaction(
    Effect.gen(function* () {
      const changed = yield* db.backfillRun.updateMany({
        where: { id: run.id, status: run.status, updatedAt: run.updatedAt },
        data: {
          status,
          ...(request.action === "update_limits" ? request.limits : {}),
        },
      });

      if (changed.count !== 1)
        return yield* new BackfillConflict({
          message: "Run state changed. Refresh and retry.",
          runId: run.id,
        });

      yield* db.backfillRunEvent.create({
        data: { runId: run.id, action: request.action, actor: input.actor, data: request.limits },
      });
      return yield* getRun(run.id);
    }),
  );

  if (!(RUN_TERMINAL_STATUSES as readonly string[]).includes(updated.status)) {
    yield* scheduling.schedule(run.id).pipe(
      Effect.catchTags({
        AddJobError: () =>
          Effect.logWarning("Backfill control dispatch deferred", { runId: run.id }),
        GetQueueError: () =>
          Effect.logWarning("Backfill control dispatch deferred", { runId: run.id }),
      }),
    );
  }
  return updated;
});
