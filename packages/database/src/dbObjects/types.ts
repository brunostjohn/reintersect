import { Schema } from "effect";

export interface DbFunction {
  readonly name: string;
  readonly args: string;
  readonly returns: string;
  readonly language: "plpgsql" | "sql";
  readonly volatility?: "VOLATILE" | "STABLE" | "IMMUTABLE";
  readonly body: string;
}

export interface DbTrigger {
  readonly name: string;
  readonly table: string;
  readonly timing: "BEFORE" | "AFTER";
  readonly events: ReadonlyArray<"INSERT" | "UPDATE" | "DELETE">;
  readonly updateOf?: ReadonlyArray<string>;
  readonly forEach: "ROW" | "STATEMENT";
  readonly when?: string;
  readonly functionName: string;
}

export interface DbCheck {
  readonly name: string;
  readonly table: string;
  readonly expression: string;
}

export interface DbPartialIndex {
  readonly name: string;
  readonly table: string;
  readonly columns: ReadonlyArray<string>;
  readonly unique: boolean;
  readonly where: string;
}

export interface DbPublication {
  readonly name: string;
  readonly tables: ReadonlyArray<string>;
}

export interface DbObjectGroup {
  readonly id: string;
  readonly functions: ReadonlyArray<DbFunction>;
  readonly triggers: ReadonlyArray<DbTrigger>;
  readonly checks: ReadonlyArray<DbCheck>;
  readonly partialIndexes: ReadonlyArray<DbPartialIndex>;
  readonly publications?: ReadonlyArray<DbPublication>;
}

export type DbObject =
  | ({ kind: "function" } & DbFunction)
  | ({ kind: "trigger" } & DbTrigger)
  | ({ kind: "check" } & DbCheck)
  | ({ kind: "partialIndex" } & DbPartialIndex)
  | ({ kind: "publication" } & DbPublication);

export type DbObjectKind = DbObject["kind"];

export type SqlExecutor = (sql: string) => Promise<ReadonlyArray<Record<string, unknown>>>;

export const LiveTrigger = Schema.Struct({
  name: Schema.String,
  table: Schema.String,
  enabled: Schema.String,
  definition: Schema.String,
});

export type LiveTrigger = typeof LiveTrigger.Type;

export const LiveFunction = Schema.Struct({
  name: Schema.String,
  definition: Schema.String,
});

export type LiveFunction = typeof LiveFunction.Type;

export const LiveCheck = Schema.Struct({
  name: Schema.String,
  table: Schema.String,
  definition: Schema.String,
});

export type LiveCheck = typeof LiveCheck.Type;

export const LivePartialIndex = Schema.Struct({
  name: Schema.String,
  table: Schema.String,
  definition: Schema.String,
});

export type LivePartialIndex = typeof LivePartialIndex.Type;

export const LivePublication = Schema.Struct({
  name: Schema.String,
  definition: Schema.String,
});

export type LivePublication = typeof LivePublication.Type;

export const DbIntrospection = Schema.Struct({
  triggers: Schema.Array(LiveTrigger),
  functions: Schema.Array(LiveFunction),
  checks: Schema.Array(LiveCheck),
  partialIndexes: Schema.Array(LivePartialIndex),
  publications: Schema.Array(LivePublication),
});

export type DbIntrospection = typeof DbIntrospection.Type;

export type DbObjectProblem = "missing" | "stale" | "disabled" | "unregistered";

export interface DbObjectFinding {
  readonly kind: DbObjectKind;
  readonly name: string;
  readonly problem: DbObjectProblem;
}

export interface MigrationMarker {
  readonly fingerprint: string;
  readonly migration: string;
}

export class DbObjectsIntrospectError extends Schema.TaggedError<DbObjectsIntrospectError>()(
  "DbObjectsIntrospectError",
  {
    stage: Schema.Literal("triggers", "functions", "checks", "partialIndexes", "publications"),
    message: Schema.String,
  },
) {}

export class DbObjectsScratchError extends Schema.TaggedError<DbObjectsScratchError>()(
  "DbObjectsScratchError",
  {
    stage: Schema.Literal("start", "schema", "registry"),
    message: Schema.String,
  },
) {}
