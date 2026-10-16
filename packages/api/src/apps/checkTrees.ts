import type { ReintersectJsonValue } from "#schemas/types";
import type { ReintersectAppJsonSchemaBudget } from "./types";
import { Array, Option, Predicate, Record, Schema } from "effect";
import {
  ReintersectApiInvalidRequestError,
  ReintersectApiRateLimitExceededError,
} from "#errors/request";
import {
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnknownError,
} from "#errors/service";
import { reintersectApiStrictAnnotations } from "#schemas/strict";
import {
  REINTERSECT_APP_JSON_SCHEMA_BUDGET,
  REINTERSECT_APP_MANIFEST_JSON_SCHEMA_BUDGET,
} from "./manifestJsonSchema";
import { openLiteral } from "./primitives";

export const REINTERSECT_APP_CHECK_TREES_MAX = 100;

export const REINTERSECT_APP_TREE_ISSUE_CODES = [
  "malformed",
  "unknownNode",
  "unknownMark",
  "invalidAttrs",
  "invalidContent",
  "limitExceeded",
] as const;

const MAX_TREE_NESTING = 64;

type Measured = Option.Option<ReintersectAppJsonSchemaBudget>;

const spend = (budget: ReintersectAppJsonSchemaBudget, nodes: number, bytes: number): Measured =>
  Option.liftPredicate(
    { nodes: budget.nodes - nodes, bytes: budget.bytes - bytes },
    (remaining) => remaining.nodes >= 0 && remaining.bytes >= 0,
  );

const measureEach = (values: ReadonlyArray<unknown>, start: Measured, nesting: number) =>
  Array.reduce(values, start, (measured, value) =>
    Option.flatMap(measured, (remaining) => measureJson(value, remaining, nesting)),
  );

const isJsonScalar = (value: unknown) =>
  value === null ||
  Predicate.isBoolean(value) ||
  (Predicate.isNumber(value) && Number.isFinite(value));

const measureJson = (
  value: unknown,
  budget: ReintersectAppJsonSchemaBudget,
  nesting: number,
): Measured => {
  if (nesting > MAX_TREE_NESTING) return Option.none();
  if (Array.isArray(value)) {
    return measureEach(value, spend(budget, value.length, value.length + 2), nesting + 1);
  }
  if (Predicate.isRecord(value)) {
    const keys = Record.keys(value);
    const bytes = Array.reduce(keys, 2, (total, key) => total + key.length + 4);

    return measureEach(Record.values(value), spend(budget, keys.length, bytes), nesting + 1);
  }
  if (Predicate.isString(value)) return spend(budget, 0, value.length + 2);

  return isJsonScalar(value) ? spend(budget, 0, String(value).length) : Option.none();
};

const withinBudget =
  (budget: ReintersectAppJsonSchemaBudget) =>
  (value: unknown): value is ReintersectJsonValue =>
    Option.isSome(measureJson(value, budget, 0));

export const ReintersectAppCheckTreeValueSchema = Schema.declare(
  withinBudget(REINTERSECT_APP_JSON_SCHEMA_BUDGET),
  {
    identifier: "ReintersectAppCheckTreeValue",
    description: `A rendered block tree as JSON, at most ${REINTERSECT_APP_JSON_SCHEMA_BUDGET.bytes} bytes`,
    jsonSchema: {},
  },
);

export const ReintersectAppCheckTreeKeySchema = Schema.String.pipe(
  Schema.minLength(1),
  Schema.maxLength(64),
);

export const ReintersectAppCheckTreeSchema = Schema.Struct({
  key: ReintersectAppCheckTreeKeySchema,
  tree: ReintersectAppCheckTreeValueSchema,
});

type CheckTree = typeof ReintersectAppCheckTreeSchema.Type;

const uniqueKeys = (trees: ReadonlyArray<CheckTree>) =>
  Array.dedupe(Array.map(trees, ({ key }) => key)).length === trees.length;

const withinBatchBudget = (trees: ReadonlyArray<CheckTree>) =>
  Option.isSome(
    measureEach(
      Array.map(trees, ({ tree }) => tree),
      Option.some(REINTERSECT_APP_MANIFEST_JSON_SCHEMA_BUDGET),
      0,
    ),
  );

export const ReintersectAppCheckTreesPayloadSchema = Schema.Struct({
  trees: Schema.Array(ReintersectAppCheckTreeSchema).pipe(
    Schema.minItems(1),
    Schema.maxItems(REINTERSECT_APP_CHECK_TREES_MAX),
    Schema.filter(uniqueKeys, { message: () => "Expected every tree key to be unique" }),
    Schema.filter(withinBatchBudget, {
      message: () =>
        `Expected the trees to total at most ${REINTERSECT_APP_MANIFEST_JSON_SCHEMA_BUDGET.bytes} bytes`,
    }),
  ),
}).annotations(reintersectApiStrictAnnotations);

export const ReintersectAppTreeIssueSchema = Schema.Struct({
  path: Schema.Array(Schema.Union(Schema.String, Schema.Number)),
  message: Schema.String,
  code: openLiteral(...REINTERSECT_APP_TREE_ISSUE_CODES),
});

export const ReintersectAppCheckTreesResultSchema = Schema.Struct({
  results: Schema.Array(
    Schema.Struct({
      key: ReintersectAppCheckTreeKeySchema,
      issues: Schema.Array(ReintersectAppTreeIssueSchema),
    }),
  ),
});

export const ReintersectAppCheckTreesError = Schema.Union(
  ReintersectApiInvalidRequestError,
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnknownError,
  ReintersectApiRateLimitExceededError,
);
