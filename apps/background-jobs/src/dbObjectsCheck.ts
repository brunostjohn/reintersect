import { PrismaClientService } from "@reintersect/database";
import {
  checkAgainstReference,
  DB_OBJECT_GROUPS,
  type DbObjectFinding,
  introspectAll,
  loadReferenceShapes,
} from "@reintersect/database/dbObjects";
import * as Sentry from "@sentry/node";
import { Array, Effect, Layer, Schema } from "effect";

const DbObjectFindingSchema = Schema.Struct({
  kind: Schema.Literal("function", "trigger", "check", "partialIndex", "publication"),
  name: Schema.String,
  problem: Schema.Literal("missing", "stale", "disabled", "unregistered"),
});

export class DbObjectsDriftError extends Schema.TaggedError<DbObjectsDriftError>()(
  "DbObjectsDriftError",
  { findings: Schema.Array(DbObjectFindingSchema) },
) {}

const reportDrift = (findings: ReadonlyArray<DbObjectFinding>) =>
  Effect.gen(function* () {
    const error = new DbObjectsDriftError({ findings });

    yield* Effect.forEach(
      findings,
      ({ kind, name, problem }) =>
        Effect.logError("Database object drifted from the registry", { kind, name, problem }),
      { discard: true },
    );
    yield* Effect.sync(() =>
      Sentry.withScope((scope) => {
        scope.setTag("worker.boot_gate", "db_objects");
        scope.setContext("db_objects", { findings });
        Sentry.captureException(error);
      }),
    );

    return yield* error;
  });

export const assertDbObjectsMatchReference = Effect.gen(function* () {
  const db = yield* PrismaClientService;

  const live = yield* introspectAll((sql) =>
    db.$queryRawUnsafe<ReadonlyArray<Record<string, unknown>>>(sql),
  );
  const reference = yield* loadReferenceShapes();
  const findings = checkAgainstReference({ groups: DB_OBJECT_GROUPS, reference, live });

  yield* Effect.annotateCurrentSpan({ "db_objects.findings": findings.length });
  yield* Array.match(findings, {
    onEmpty: () => Effect.void,
    onNonEmpty: reportDrift,
  });
}).pipe(Effect.withSpan("worker.assertDbObjectsMatchReference"));

export const DbObjectsGateLive = Layer.effectDiscard(assertDbObjectsMatchReference);
