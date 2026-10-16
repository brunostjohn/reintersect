import { type Schema as JsonSchema, type OutputUnit, Validator } from "@cfworker/json-schema";
import {
  measureReintersectAppJsonSchema,
  REINTERSECT_APP_JSON_SCHEMA_BUDGET,
} from "@reintersect/api/apps";
import { Array, Either, Match, Option, pipe, Schema, String } from "effect";

export const APP_JSON_SCHEMA_DRAFT = "2020-12";
export const APP_JSON_SCHEMA_MAX_ISSUES = 20;

export const AppJsonSchemaProblemSchema = Schema.Literal(
  "missing",
  "unknown",
  "mistyped",
  "invalid",
);
export type AppJsonSchemaProblem = typeof AppJsonSchemaProblemSchema.Type;

export const AppJsonSchemaIssueSchema = Schema.Struct({
  path: Schema.Array(Schema.Union(Schema.String, Schema.Number)),
  problem: AppJsonSchemaProblemSchema,
  message: Schema.String,
});
export type AppJsonSchemaIssue = typeof AppJsonSchemaIssueSchema.Type;

const UMBRELLA_KEYWORDS = [
  "properties",
  "patternProperties",
  "additionalProperties",
  "unevaluatedProperties",
  "items",
  "prefixItems",
  "additionalItems",
  "unevaluatedItems",
  "contains",
  "allOf",
  "anyOf",
  "oneOf",
  "if",
  "then",
  "else",
  "dependentSchemas",
  "$ref",
];

const REQUIRED_PROPERTY = /required property "(.+)"/u;

const decodePointerSegment = (segment: string) =>
  segment.replaceAll("~1", "/").replaceAll("~0", "~");

const instancePath = (location: string) =>
  pipe(
    String.split(location.replace(/^#\/?/u, ""), "/"),
    Array.filter(String.isNonEmpty),
    Array.map(decodePointerSegment),
  );

const issueOf = ({ keyword, instanceLocation, error }: OutputUnit): AppJsonSchemaIssue => {
  const path = instancePath(instanceLocation);

  return Match.value(keyword).pipe(
    Match.when("required", () => ({
      path: Option.match(Option.fromNullable(REQUIRED_PROPERTY.exec(error)?.[1]), {
        onNone: () => path,
        onSome: (property) => [...path, property],
      }),
      problem: "missing" as const,
      message: error,
    })),
    Match.when("false", () => ({ path, problem: "unknown" as const, message: "Not allowed" })),
    Match.when("type", () => ({ path, problem: "mistyped" as const, message: error })),
    Match.orElse(() => ({ path, problem: "invalid" as const, message: error })),
  );
};

const samePath = Array.getEquivalence(
  (left: string | number, right: string | number) => left === right,
);

const startsWithPath = (path: AppJsonSchemaIssue["path"], prefix: AppJsonSchemaIssue["path"]) =>
  path.length > prefix.length && samePath(path.slice(0, prefix.length), prefix);

const withoutShadowedUnknowns = (issues: ReadonlyArray<AppJsonSchemaIssue>) =>
  Array.filter(
    issues,
    (issue) =>
      issue.problem !== "unknown" ||
      !Array.some(
        issues,
        (other) => other.problem !== "unknown" && startsWithPath(other.path, issue.path),
      ),
  );

const UNUSABLE_SCHEMA: ReadonlyArray<AppJsonSchemaIssue> = [
  { path: [], problem: "invalid", message: "The schema could not be used" },
];

export const appJsonSchemaWithinBudget = (schema: unknown) =>
  Either.isRight(measureReintersectAppJsonSchema(schema, REINTERSECT_APP_JSON_SCHEMA_BUDGET));

export interface ValidateAgainstJsonSchemaOptions {
  readonly schema: unknown;
  readonly value: unknown;
}

export const validateAgainstJsonSchema = ({ schema, value }: ValidateAgainstJsonSchemaOptions) =>
  Either.match(
    Either.liftPredicate(schema, appJsonSchemaWithinBudget, () => UNUSABLE_SCHEMA).pipe(
      Either.flatMap((usable) =>
        Either.try(() =>
          new Validator(usable as JsonSchema, APP_JSON_SCHEMA_DRAFT, false).validate(value),
        ),
      ),
    ),
    {
      onLeft: () => UNUSABLE_SCHEMA,
      onRight: ({ errors }) =>
        pipe(
          Array.filter(errors, ({ keyword }) => !Array.contains(UMBRELLA_KEYWORDS, keyword)),
          Array.map(issueOf),
          Array.dedupeWith((left, right) => samePath(left.path, right.path)),
          withoutShadowedUnknowns,
          Array.take(APP_JSON_SCHEMA_MAX_ISSUES),
        ),
    },
  );
