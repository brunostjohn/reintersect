import type { JSONSchema7 } from "@ai-sdk/provider";
import { TypeValidationError } from "@ai-sdk/provider";
import { jsonSchema } from "ai";
import { Effect, JSONSchema, Predicate, Record, Schema, SchemaAST, Stream } from "effect";

const EMPTY_OBJECT_JSON_SCHEMA: JSONSchema7 = {
  type: "object",
  properties: {},
  additionalProperties: false,
};

const isEmptyStruct = (ast: SchemaAST.AST) =>
  SchemaAST.isTypeLiteral(ast) &&
  ast.propertySignatures.length === 0 &&
  ast.indexSignatures.length === 0;

const optionalTopLevelKeys = (schema: JSONSchema7) => {
  const required = new Set(schema.required ?? []);

  return new Set(Object.keys(schema.properties ?? {}).filter((key) => !required.has(key)));
};

const isBlankInput = (value: unknown) =>
  value === null || (Predicate.isString(value) && value.trim().length === 0);

const withoutBlankOptionals = (optionalKeys: ReadonlySet<string>, value: unknown) =>
  Predicate.isRecord(value)
    ? Record.filter(value, (entry, key) => !(optionalKeys.has(key) && isBlankInput(entry)))
    : value;

export const toJsonSchema7 = <A, I>(schema: Schema.Schema<A, I, never>) =>
  isEmptyStruct(schema.ast) ? EMPTY_OBJECT_JSON_SCHEMA : (JSONSchema.make(schema) as JSONSchema7);

export const toAiSchema = <A, I>(
  schema: Schema.Schema<A, I, never>,
  dropBlankOptionals = false,
) => {
  const standard = Schema.standardSchemaV1(schema);
  const resolved = toJsonSchema7(schema);

  return jsonSchema<A>(resolved, {
    validate: async (value) => {
      const result = await standard["~standard"].validate(
        dropBlankOptionals ? withoutBlankOptionals(optionalTopLevelKeys(resolved), value) : value,
      );
      return "value" in result
        ? { success: true, value: result.value }
        : { success: false, error: new TypeValidationError({ value, cause: result.issues }) };
    },
  });
};

export const isStream = (u: unknown): u is Stream.Stream<unknown, unknown, unknown> =>
  Predicate.hasProperty(u, Stream.StreamTypeId) || Effect.isEffect(u);
