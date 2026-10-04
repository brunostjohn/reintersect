import { PGlite } from "@electric-sql/pglite";
import { Effect } from "effect";
import { diffDbObjects } from "./check.ts";
import { introspectAll } from "./introspect.ts";
import { renderAll } from "./render.ts";
import { type DbObjectGroup, DbObjectsScratchError, type SqlExecutor } from "./types.ts";

export const pgliteExecutor =
  (pglite: PGlite): SqlExecutor =>
  (sql) =>
    pglite.query<Record<string, unknown>>(sql).then(({ rows }) => rows);

export interface ExpectedShapesOptions {
  readonly groups: ReadonlyArray<DbObjectGroup>;
  readonly schemaSql: string;
}

const scratchStep = (stage: DbObjectsScratchError["stage"], run: () => Promise<unknown>) =>
  Effect.tryPromise({
    try: run,
    catch: (cause) => new DbObjectsScratchError({ stage, message: String(cause) }),
  });

export const expectedShapes = ({ groups, schemaSql }: ExpectedShapesOptions) =>
  Effect.acquireRelease(
    Effect.tryPromise({
      try: () => PGlite.create(),
      catch: (cause) => new DbObjectsScratchError({ stage: "start", message: String(cause) }),
    }),
    (pglite) => Effect.promise(() => pglite.close()),
  ).pipe(
    Effect.tap((pglite) => scratchStep("schema", () => pglite.exec(schemaSql))),
    Effect.tap((pglite) => scratchStep("registry", () => pglite.exec(renderAll(groups)))),
    Effect.flatMap((pglite) => introspectAll(pgliteExecutor(pglite))),
    Effect.scoped,
    Effect.withSpan("dbObjects.expectedShapes"),
  );

export interface CheckDbObjectsOptions extends ExpectedShapesOptions {
  readonly execute: SqlExecutor;
}

export const checkDbObjects = ({ groups, schemaSql, execute }: CheckDbObjectsOptions) =>
  Effect.all({
    reference: expectedShapes({ groups, schemaSql }),
    live: introspectAll(execute),
  }).pipe(
    Effect.map(({ reference, live }) => diffDbObjects({ expected: groups, reference, live })),
    Effect.withSpan("dbObjects.check"),
  );
