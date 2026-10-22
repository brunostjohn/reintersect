import type { ProcessBackfillOptions, SealedRowsTally } from "./types";
import { Array, Effect, Option, Schema } from "effect";
import { SEALED_TABLES } from "./encryptionKeyRotationTables";
import { workspaceFilter } from "./mediaDiscovery";
import { BackfillItemFailed } from "./types";

const SealedTableCheckpointSchema = Schema.Struct({
  runId: Schema.String,
  after: Schema.NullOr(Schema.String),
  resealed: Schema.Number,
  raced: Schema.Number,
  current: Schema.Number,
  unreadable: Schema.Number,
});

const UNSTARTED = { after: null, resealed: 0, raced: 0, current: 0, unreadable: 0 };

const addTally = (total: SealedRowsTally, step: SealedRowsTally) => ({
  resealed: total.resealed + step.resealed,
  raced: total.raced + step.raced,
  current: total.current + step.current,
  unreadable: total.unreadable + step.unreadable,
});

export const processSealedTable = Effect.fn("backfills.encryptionKeyRotation.process")(function* (
  request: ProcessBackfillOptions,
) {
  yield* Effect.annotateCurrentSpan("table", request.target.id);

  const table = yield* Option.match(
    Array.findFirst(SEALED_TABLES, (candidate) => candidate.table === request.target.id),
    {
      onNone: () => Effect.fail(new BackfillItemFailed({ code: "unknown_table" })),
      onSome: Effect.succeed,
    },
  );

  if (table.global && request.scope.kind !== "all") {
    return { status: "skipped", reason: "global_table" } as const;
  }

  const checkpoint = yield* Schema.decodeUnknown(Schema.NullOr(SealedTableCheckpointSchema))(
    request.checkpoint,
  ).pipe(
    Effect.map((decoded) =>
      Option.fromNullable(decoded).pipe(
        Option.filter(({ runId }) => runId === request.runId),
        Option.getOrElse(() => UNSTARTED),
      ),
    ),
  );
  const step = yield* table.step({
    workspaces: workspaceFilter(request.scope),
    after: checkpoint.after,
  });
  const tally = addTally(checkpoint, step.tally);

  if (step.full) {
    return {
      status: "pending",
      checkpoint: { ...tally, runId: request.runId, after: step.after },
    } as const;
  }

  if (tally.unreadable > 0) {
    yield* Effect.logWarning("Stored secrets open with no configured key", {
      table: table.table,
      unreadable: tally.unreadable,
    });

    return yield* new BackfillItemFailed({ code: "unreadable_envelope" });
  }

  if (tally.resealed + tally.raced === 0) {
    return { status: "skipped", reason: "already_complete" } as const;
  }

  return { status: "succeeded", metrics: tally } as const;
});
