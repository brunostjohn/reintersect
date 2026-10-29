import { Effect, Schema } from "effect";
import {
  DbObjectsIntrospectError,
  LiveCheck,
  LiveFunction,
  LivePartialIndex,
  LivePublication,
  LiveTrigger,
  type SqlExecutor,
} from "./types.ts";

const TRIGGERS_SQL = `
SELECT t.tgname::text AS "name", c.relname::text AS "table", t.tgenabled::text AS "enabled",
  pg_get_triggerdef(t.oid) AS "definition"
FROM pg_trigger t
JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE NOT t.tgisinternal AND n.nspname = current_schema()
ORDER BY t.tgname`;

const FUNCTIONS_SQL = `
SELECT p.proname::text AS "name", pg_get_functiondef(p.oid) AS "definition"
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = current_schema()
  AND p.prokind IN ('f', 'p')
  AND NOT EXISTS (
    SELECT 1 FROM pg_depend d
    WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e'
  )
ORDER BY p.proname`;

const CHECKS_SQL = `
SELECT con.conname::text AS "name", c.relname::text AS "table", pg_get_constraintdef(con.oid) AS "definition"
FROM pg_constraint con
JOIN pg_class c ON c.oid = con.conrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE con.contype = 'c' AND n.nspname = current_schema()
ORDER BY con.conname`;

const PARTIAL_INDEXES_SQL = `
SELECT indexname::text AS "name", tablename::text AS "table", indexdef AS "definition"
FROM pg_indexes
WHERE schemaname = current_schema() AND indexdef LIKE '% WHERE %'
ORDER BY indexname`;

const PUBLICATIONS_SQL = `
SELECT p.pubname::text AS "name",
  coalesce(string_agg(pt.tablename::text, ', ' ORDER BY pt.tablename COLLATE "C"), '') AS "definition"
FROM pg_publication p
LEFT JOIN pg_publication_tables pt ON pt.pubname = p.pubname AND pt.schemaname = current_schema()
GROUP BY p.pubname
ORDER BY p.pubname`;

interface IntrospectQueryOptions<A> {
  readonly execute: SqlExecutor;
  readonly stage: DbObjectsIntrospectError["stage"];
  readonly sql: string;
  readonly row: Schema.Schema<A>;
}

const introspectQuery = <A>({ execute, stage, sql, row }: IntrospectQueryOptions<A>) =>
  Effect.tryPromise({
    try: () => execute(sql),
    catch: (cause) => new DbObjectsIntrospectError({ stage, message: String(cause) }),
  }).pipe(
    Effect.flatMap((rows) =>
      Effect.try({
        try: () => Schema.decodeUnknownSync(Schema.Array(row))(rows),
        catch: (cause) => new DbObjectsIntrospectError({ stage, message: String(cause) }),
      }),
    ),
    Effect.withSpan("dbObjects.introspect", { attributes: { stage } }),
  );

export const introspectTriggers = (execute: SqlExecutor) =>
  introspectQuery({ execute, stage: "triggers", sql: TRIGGERS_SQL, row: LiveTrigger });

export const introspectFunctions = (execute: SqlExecutor) =>
  introspectQuery({ execute, stage: "functions", sql: FUNCTIONS_SQL, row: LiveFunction });

export const introspectChecks = (execute: SqlExecutor) =>
  introspectQuery({ execute, stage: "checks", sql: CHECKS_SQL, row: LiveCheck });

export const introspectPartialIndexes = (execute: SqlExecutor) =>
  introspectQuery({
    execute,
    stage: "partialIndexes",
    sql: PARTIAL_INDEXES_SQL,
    row: LivePartialIndex,
  });

export const introspectPublications = (execute: SqlExecutor) =>
  introspectQuery({ execute, stage: "publications", sql: PUBLICATIONS_SQL, row: LivePublication });

export const introspectAll = (execute: SqlExecutor) =>
  Effect.all({
    triggers: introspectTriggers(execute),
    functions: introspectFunctions(execute),
    checks: introspectChecks(execute),
    partialIndexes: introspectPartialIndexes(execute),
    publications: introspectPublications(execute),
  });
