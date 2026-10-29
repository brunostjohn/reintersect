import type { JSONSchema7 } from "@ai-sdk/provider";
import { jsonSchema } from "ai";
import { Either, JSONSchema, Schema } from "effect";

export const subscriptionJsonSchema = <A, I>(schema: Schema.Schema<A, I>) => {
  const definitions: Record<string, JSONSchema.JsonSchema7> = {};
  const inlined = JSONSchema.fromAST(schema.ast, {
    definitions,
    topLevelReferenceStrategy: "skip",
  });

  const root = Object.keys(definitions).length === 0 ? inlined : { ...inlined, $defs: definitions };

  return root as JSONSchema7;
};

export const subscriptionObjectSchema = <A, I>(schema: Schema.Schema<A, I>) => {
  const decode = Schema.decodeUnknownEither(schema);

  return jsonSchema<A>(subscriptionJsonSchema(schema), {
    validate: (value) =>
      Either.match(decode(value), {
        onLeft: (error) => ({ success: false, error }) as const,
        onRight: (decoded) => ({ success: true, value: decoded }) as const,
      }),
  });
};
