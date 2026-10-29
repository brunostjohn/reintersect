import { describe, expect, it } from "@effect/vitest";
import { PrismaClientService } from "@reintersect/database";
import {
  allObjects,
  DB_OBJECT_GROUPS,
  type DbIntrospection,
  loadReferenceShapes,
  ZERO_PUBLICATION_NAME,
} from "@reintersect/database/dbObjects";
import { Array, Effect, Exit, Layer, Match, Option } from "effect";
import { vi } from "vitest";
import { assertDbObjectsMatchReference, DbObjectsDriftError } from "#dbObjectsCheck";

const sentry = vi.hoisted(() => ({
  captureException: vi.fn(),
  setContext: vi.fn(),
  setTag: vi.fn(),
}));

vi.mock("@sentry/node", () => ({
  captureException: sentry.captureException,
  withScope: (callback: (scope: unknown) => void) =>
    callback({ setContext: sentry.setContext, setTag: sentry.setTag }),
}));

const rowsFor = (live: DbIntrospection, sql: string) =>
  Match.value(sql).pipe(
    Match.when(
      (query) => query.includes("pg_trigger"),
      () => live.triggers,
    ),
    Match.when(
      (query) => query.includes("pg_proc"),
      () => live.functions,
    ),
    Match.when(
      (query) => query.includes("pg_constraint"),
      () => live.checks,
    ),
    Match.when(
      (query) => query.includes("pg_publication"),
      () => live.publications,
    ),
    Match.orElse(() => live.partialIndexes),
  );

const prismaReturning = (live: DbIntrospection) =>
  Layer.succeed(PrismaClientService, {
    $queryRawUnsafe: (sql: string) => Promise.resolve(rowsFor(live, sql)),
  } as never);

const registeredTrigger = () =>
  Option.getOrThrow(
    Array.findFirst(allObjects(DB_OBJECT_GROUPS), (object) => object.kind === "trigger"),
  );

describe("assertDbObjectsMatchReference", () => {
  it.effect("succeeds when the live database matches the committed reference", () =>
    Effect.gen(function* () {
      const reference = yield* loadReferenceShapes();

      const exit = yield* assertDbObjectsMatchReference.pipe(
        Effect.provide(prismaReturning(reference)),
        Effect.exit,
      );

      expect(exit).toStrictEqual(Exit.void);
    }),
  );

  it.effect(
    "fails with the drift finding and reports it when a registered trigger is missing",
    () =>
      Effect.gen(function* () {
        const reference = yield* loadReferenceShapes();
        const trigger = registeredTrigger();

        const live = {
          ...reference,
          triggers: reference.triggers.filter(({ name }) => name !== trigger.name),
        };

        const exit = yield* assertDbObjectsMatchReference.pipe(
          Effect.provide(prismaReturning(live)),
          Effect.exit,
        );

        expect(exit).toStrictEqual(
          Exit.fail(
            new DbObjectsDriftError({
              findings: [{ kind: "trigger", name: trigger.name, problem: "missing" }],
            }),
          ),
        );
        expect(sentry.captureException).toHaveBeenCalledOnce();
        expect(sentry.setTag).toHaveBeenCalledWith("worker.boot_gate", "db_objects");
      }),
  );

  it.effect("fails with a stale publication when the Zero publication lost its tables", () =>
    Effect.gen(function* () {
      const reference = yield* loadReferenceShapes();

      const live = {
        ...reference,
        publications: reference.publications.map((publication) => ({
          ...publication,
          definition: "",
        })),
      };

      const exit = yield* assertDbObjectsMatchReference.pipe(
        Effect.provide(prismaReturning(live)),
        Effect.exit,
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new DbObjectsDriftError({
            findings: [{ kind: "publication", name: ZERO_PUBLICATION_NAME, problem: "stale" }],
          }),
        ),
      );
    }),
  );
});
