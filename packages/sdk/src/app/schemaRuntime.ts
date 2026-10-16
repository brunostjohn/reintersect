import type { ReintersectSchema } from "./schemaTypes";
import { Either, Option, Predicate, pipe, Record, Schema } from "effect";

const JSON_SCHEMA_TARGET = "draft-2020-12";

const StandardPropsSchema = Schema.Struct({
  version: Schema.Literal(1),
  vendor: Schema.String,
  validate: Schema.declare(Predicate.isFunction),
  jsonSchema: Schema.Struct({
    input: Schema.declare(Predicate.isFunction),
    output: Schema.declare(Predicate.isFunction),
  }),
});

const isReintersectSchema = (value: unknown): value is ReintersectSchema =>
  Predicate.hasProperty(value, "~standard") && Schema.is(StandardPropsSchema)(value["~standard"]);

export const requireSchema = (value: unknown, label: string) => {
  if (!isReintersectSchema(value)) {
    throw new TypeError(
      `${label} must be a Standard Schema with JSON Schema support (zod 4.2+, arktype, or valibot with toStandardJsonSchema()).`,
    );
  }
  return value;
};

export const optionalSchema = (value: unknown, label: string) =>
  value === undefined ? undefined : requireSchema(value, label);

export const jsonSchemaOf = (schema: ReintersectSchema, label: string) =>
  Either.getOrThrowWith(
    Either.try(() => schema["~standard"].jsonSchema.input({ target: JSON_SCHEMA_TARGET })),
    (cause) =>
      new TypeError(
        `${label} cannot be converted to JSON Schema: ${cause instanceof Error ? cause.message : String(cause)}`,
      ),
  );

const PropertiesSchema = Schema.Struct({
  properties: Schema.Record({ key: Schema.String, value: Schema.Unknown }),
});

export const propertyNames = (schema: ReintersectSchema, label: string) =>
  pipe(
    Schema.decodeUnknownOption(PropertiesSchema)(jsonSchemaOf(schema, label)),
    Option.map(({ properties }) => Record.keys(properties)),
    Option.getOrElse((): ReadonlyArray<string> => []),
  );
