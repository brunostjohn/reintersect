import type { ReintersectSchema } from "#app/schemaTypes";
import type { StandardJSONSchemaV1 } from "#app/standardSchema";
import { Effect, JSONSchema, Match, ParseResult, Schema } from "effect";

const jsonSchemaTarget = (target: StandardJSONSchemaV1.Target) =>
  Match.value(target).pipe(
    Match.when("draft-07", () => "jsonSchema7" as const),
    Match.when("openapi-3.0", () => "openApi3.1" as const),
    Match.orElse(() => "jsonSchema2020-12" as const),
  );

const jsonSchemaOf =
  <A, I>(schema: Schema.Schema<A, I, never>) =>
  (options: StandardJSONSchemaV1.Options) => ({
    ...JSONSchema.make(schema, { target: jsonSchemaTarget(options.target) }),
  });

const adapt = <Input, Output, A, I>(
  schema: Schema.Schema<A, I, never>,
  validating: Schema.Schema<Output, Input, never>,
): ReintersectSchema<Input, Output> => ({
  "~standard": {
    version: 1,
    vendor: "effect",
    validate: Schema.standardSchemaV1(validating)["~standard"].validate,
    jsonSchema: {
      input: jsonSchemaOf(schema),
      output: jsonSchemaOf(Schema.typeSchema(schema)),
    },
  },
});

export const decodingSchema = <A, I>(schema: Schema.Schema<A, I, never>) => adapt(schema, schema);

export const normalizingSchema = <A, I>(schema: Schema.Schema<A, I, never>) => {
  const encoded = Schema.encodedSchema(schema);

  return adapt(
    schema,
    Schema.transformOrFail(encoded, encoded, {
      strict: true,
      decode: (value) =>
        ParseResult.decodeUnknown(schema)(value).pipe(Effect.flatMap(ParseResult.encode(schema))),
      encode: ParseResult.succeed,
    }),
  );
};

export const optionalDecodingSchema = <A, I>(schema: Schema.Schema<A, I, never> | undefined) =>
  schema === undefined ? undefined : decodingSchema(schema);
