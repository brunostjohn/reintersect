import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Order, Schema } from "effect";
import { getRun } from "./persistence";
import { findBackfill } from "./registry";
import { BackfillScheduling } from "./scheduling";
import { StartBackfillSchema } from "./schemas";
import { BackfillConflict, BackfillInvalidRequest } from "./types";

interface StartOptions {
  readonly request: unknown;
  readonly actor: string;
  readonly retryOfId?: string;
  readonly cutoff?: Date;
}

export const startBackfill = Effect.fn("backfill.start")(function* (options: StartOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* BackfillScheduling;

  const request = yield* Schema.decodeUnknown(StartBackfillSchema, { onExcessProperty: "error" })(
    options.request,
  ).pipe(
    Effect.catchTag(
      "ParseError",
      () => new BackfillInvalidRequest({ message: "Invalid run request." }),
    ),
  );
  const definition = yield* findBackfill(request.backfillId);
  const parameters = yield* definition
    .decodeParameters(request.parameters)
    .pipe(
      Effect.catchTag(
        "ParseError",
        () => new BackfillInvalidRequest({ message: "Invalid backfill parameters." }),
      ),
    );
  const workspaceIds =
    request.scope.kind === "all"
      ? []
      : Array.sort(Array.dedupe(request.scope.workspaceIds), Order.string);
  const concurrency = request.limits?.concurrency ?? definition.maxConcurrency;
  const itemsPerMinute = request.limits?.itemsPerMinute ?? 60;

  if (concurrency > definition.maxConcurrency) {
    return yield* new BackfillInvalidRequest({
      message: "Concurrency exceeds this backfill's limit.",
    });
  }

  const fingerprint = JSON.stringify({
    definitionId: definition.id,
    definitionVersion: definition.version,
    mode: request.mode,
    scopeKind: request.scope.kind,
    workspaceIds,
    parameters,
    concurrency,
    itemsPerMinute,
    note: request.note ?? null,
    retryOfId: options.retryOfId ?? null,
  });
  const existing = yield* db.backfillRun.findUnique({ where: { requestId: request.requestId } });

  if (existing) {
    if (existing.requestFingerprint !== fingerprint) {
      return yield* new BackfillConflict({
        message: "Request ID was already used with different inputs.",
        runId: existing.id,
      });
    }
    return existing;
  }

  if (workspaceIds.length > 0) {
    const count = yield* db.organization.count({ where: { id: { in: workspaceIds } } });
    if (count !== workspaceIds.length) {
      return yield* new BackfillInvalidRequest({ message: "One or more workspaces do not exist." });
    }
  }

  const now = new Date(yield* Clock.currentTimeMillis);
  const run = yield* db.$transaction(
    Effect.gen(function* () {
      const runId = createId();
      const inserted = yield* db.backfillRun.createMany({
        data: {
          id: runId,
          definitionId: definition.id,
          definitionVersion: definition.version,
          mode: request.mode,
          status: "queued",
          scopeKind: request.scope.kind,
          workspaceIds,
          parameters,
          concurrency,
          itemsPerMinute,
          requestedBy: options.actor,
          note: request.note,
          requestId: request.requestId,
          requestFingerprint: fingerprint,
          cutoff: options.cutoff ?? now,
          activeKey: request.mode === "execute" ? definition.id : null,
          retryOfId: options.retryOfId,
        },
        skipDuplicates: true,
      });
      if (inserted.count === 0) {
        const duplicate = yield* db.backfillRun.findUnique({
          where: { requestId: request.requestId },
        });
        if (duplicate?.requestFingerprint === fingerprint) return duplicate;

        const active = yield* db.backfillRun.findUnique({ where: { activeKey: definition.id } });
        return yield* new BackfillConflict({
          message: "A run of this backfill is already unfinished, or the request ID is in use.",
          runId: active?.id ?? duplicate?.id,
        });
      }

      yield* db.backfillRunEvent.create({
        data: {
          runId,
          action: options.retryOfId ? "retry_requested" : "created",
          actor: options.actor,
        },
      });
      return yield* getRun(runId);
    }),
  );

  yield* scheduling.schedule(run.id).pipe(
    Effect.catchTags({
      AddJobError: () =>
        Effect.logWarning("Backfill dispatch deferred to recovery", { runId: run.id }),
      GetQueueError: () =>
        Effect.logWarning("Backfill dispatch deferred to recovery", { runId: run.id }),
    }),
  );

  return run;
});
