import type { JSONSchema7 } from "@ai-sdk/provider";
import { TypeValidationError } from "@ai-sdk/provider";
import { jsonSchema } from "ai";
import { Effect, JSONSchema, Predicate, Schema, SchemaAST, Stream } from "effect";

const EMPTY_OBJECT_JSON_SCHEMA: JSONSchema7 = {
  type: "object",
  properties: {},
  additionalProperties: false,
};

const isEmptyStruct = (ast: SchemaAST.AST) =>
  SchemaAST.isTypeLiteral(ast) &&
  ast.propertySignatures.length === 0 &&
  ast.indexSignatures.length === 0;

export const toAiSchema = <A, I>(schema: Schema.Schema<A, I, never>) => {
  const standard = Schema.standardSchemaV1(schema);
  return jsonSchema<A>(
    isEmptyStruct(schema.ast) ? EMPTY_OBJECT_JSON_SCHEMA : (JSONSchema.make(schema) as JSONSchema7),
    {
      validate: async (value) => {
        const result = await standard["~standard"].validate(value);
        return "value" in result
          ? { success: true, value: result.value }
          : { success: false, error: new TypeValidationError({ value, cause: result.issues }) };
      },
    },
  );
};

export const isStream = (u: unknown): u is Stream.Stream<unknown, unknown, unknown> =>
  Predicate.hasProperty(u, Stream.StreamTypeId) || Effect.isEffect(u);
