import { JSONSchema, SchemaAST } from "effect";

export const withoutClosedProperties = (schema: Record<string, unknown>) => {
  if (schema.additionalProperties !== false) {
    return schema;
  }

  const { additionalProperties: _closed, ...open } = schema;

  return open;
};

export const toInputSchema = (ast: SchemaAST.AST): Record<string, unknown> => {
  if (SchemaAST.getPropertySignatures(ast).length === 0) {
    return { type: "object", properties: {}, required: [] };
  }

  const $defs: Record<string, JSONSchema.JsonSchema7> = {};
  const schema = withoutClosedProperties(
    JSONSchema.fromAST(ast, {
      definitions: $defs,
      topLevelReferenceStrategy: "skip",
    }) as unknown as Record<string, unknown>,
  );

  return Object.keys($defs).length === 0 ? schema : { ...schema, $defs };
};
