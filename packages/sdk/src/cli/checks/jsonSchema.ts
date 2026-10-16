import type { ReintersectSchema } from "#app/schemaTypes";
import { Array, Either, Match, Option, Order, Predicate, pipe, Record, Schema } from "effect";

export type JsonSchema = Readonly<Record<string, unknown>>;

export type SchemaDirection = "input" | "output";

const JSON_SCHEMA_TARGET = "draft-2020-12";

const MAX_REF_DEPTH = 16;

const MAX_MESSAGE_LENGTH = 240;

const JsonSchemaSchema = Schema.Record({ key: Schema.String, value: Schema.Unknown });

const StringListSchema = Schema.Array(Schema.String);

const asJsonSchema = (value: unknown) => Schema.decodeUnknownOption(JsonSchemaSchema)(value);

export const describeCause = (cause: unknown) => {
  const text = cause instanceof Error ? cause.message : String(cause);
  const compact = text.replace(/\s+/gu, " ").trim();

  return compact.length > MAX_MESSAGE_LENGTH
    ? `${compact.slice(0, MAX_MESSAGE_LENGTH - 1)}…`
    : compact;
};

export const convertSchema = (schema: ReintersectSchema, direction: SchemaDirection) =>
  pipe(
    Either.try({
      try: () => schema["~standard"].jsonSchema[direction]({ target: JSON_SCHEMA_TARGET }),
      catch: describeCause,
    }),
    Either.map((converted) => Option.getOrElse(asJsonSchema(converted), (): JsonSchema => ({}))),
  );

const refTarget = (root: JsonSchema, ref: string) =>
  pipe(
    Option.liftPredicate(ref, (value) => value.startsWith("#/")),
    Option.map((value) => value.slice(2).split("/")),
    Option.flatMap((segments) =>
      Array.reduce(segments, Option.some<unknown>(root), (current, segment) =>
        Option.flatMap(current, (value) =>
          Predicate.isRecord(value) ? Option.fromNullable(value[segment]) : Option.none(),
        ),
      ),
    ),
    Option.flatMap(asJsonSchema),
  );

export const resolveSchema = (root: JsonSchema, schema: JsonSchema, depth = 0): JsonSchema =>
  pipe(
    Option.fromNullable(schema.$ref),
    Option.filter(Predicate.isString),
    Option.filter(() => depth < MAX_REF_DEPTH),
    Option.flatMap((ref) => refTarget(root, ref)),
    Option.match({
      onNone: () => schema,
      onSome: (target) => ({
        ...resolveSchema(root, target, depth + 1),
        ...Record.remove(schema, "$ref"),
      }),
    }),
  );

const UnknownListSchema = Schema.Array(Schema.Unknown);

export const schemaList = (value: unknown) =>
  pipe(
    Schema.decodeUnknownOption(UnknownListSchema)(value),
    Option.getOrElse((): ReadonlyArray<unknown> => []),
    Array.filterMap(asJsonSchema),
  );

export const nonNullVariant = (root: JsonSchema, schema: JsonSchema) =>
  pipe(
    [...schemaList(schema.anyOf), ...schemaList(schema.oneOf)],
    Array.map((variant) => resolveSchema(root, variant)),
    Array.findFirst((variant) => variant.type !== "null"),
    Option.getOrElse(() => schema),
  );

export const propertiesOf = (root: JsonSchema, schema: JsonSchema) =>
  pipe(
    asJsonSchema(resolveSchema(root, schema).properties),
    Option.map(Record.filterMap(asJsonSchema)),
    Option.getOrElse((): Readonly<Record<string, JsonSchema>> => ({})),
  );

export const requiredOf = (root: JsonSchema, schema: JsonSchema) =>
  pipe(
    Schema.decodeUnknownOption(StringListSchema)(resolveSchema(root, schema).required),
    Option.getOrElse((): ReadonlyArray<string> => []),
  );

const sortedKeys = (value: unknown) =>
  Predicate.isRecord(value)
    ? Record.fromEntries(
        Array.sort(
          Record.toEntries(value),
          Order.mapInput(Order.string, ([key]: readonly [string, unknown]) => key),
        ),
      )
    : value;

export const canonicalJson = (value: unknown) =>
  JSON.stringify(value, (_key, inner: unknown) => sortedKeys(inner)) ?? "undefined";

const SHAPE_ONLY_KEYS = ["default", "required", "additionalProperties", "$schema"];

export const withoutKeywords = (value: unknown): unknown =>
  Match.value(value).pipe(
    Match.when(Array.isArray, (list) => Array.map(list, withoutKeywords)),
    Match.when(Predicate.isRecord, (record) =>
      Record.map(
        Record.filter(record, (_inner, key) => !SHAPE_ONLY_KEYS.includes(key)),
        withoutKeywords,
      ),
    ),
    Match.orElse(() => value),
  );
