import { JSONSchema, Option, SchemaAST } from "effect";

export const withoutClosedProperties = (schema: Record<string, unknown>) => {
  if (schema.additionalProperties !== false) {
    return schema;
  }

  const { additionalProperties: _closed, ...open } = schema;

  return open;
};

const jsonSchemaOf = (ast: SchemaAST.AST) => {
  const $defs: Record<string, JSONSchema.JsonSchema7> = {};
  const schema = withoutClosedProperties(
    JSONSchema.fromAST(ast, {
      definitions: $defs,
      topLevelReferenceStrategy: "skip",
    }) as unknown as Record<string, unknown>,
  );

  return Object.keys($defs).length === 0 ? schema : { ...schema, $defs };
};

export const toInputSchema = (ast: SchemaAST.AST): Record<string, unknown> =>
  SchemaAST.getPropertySignatures(ast).length === 0
    ? { type: "object", properties: {}, required: [] }
    : jsonSchemaOf(ast);

export const toOutputSchema = (ast: SchemaAST.AST) =>
  Option.liftPredicate(jsonSchemaOf(ast), (schema) => schema.type === "object").pipe(
    Option.getOrUndefined,
  );
