import type { JsonSchemaScope } from "./types";
import { Array, Option, pipe, Record, Schema } from "effect";

const REF_DEPTH_MAX = 16;

const LOCAL_REF = /^#\/(\$defs|definitions)\/(.+)$/u;

const UnknownRecord = Schema.Record({ key: Schema.String, value: Schema.Unknown });

const JsonSchemaNode = Schema.Struct({
  $ref: Schema.optional(Schema.String),
  type: Schema.optional(Schema.Union(Schema.String, Schema.Array(Schema.String))),
  title: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  enum: Schema.optional(Schema.Array(Schema.Unknown)),
  const: Schema.optional(Schema.Unknown),
  default: Schema.optional(Schema.Unknown),
  properties: Schema.optional(UnknownRecord),
  required: Schema.optional(Schema.Array(Schema.String)),
  anyOf: Schema.optional(Schema.Array(Schema.Unknown)),
  oneOf: Schema.optional(Schema.Array(Schema.Unknown)),
  maxLength: Schema.optional(Schema.Number),
  format: Schema.optional(Schema.String),
  writeOnly: Schema.optional(Schema.Boolean),
  $defs: Schema.optional(UnknownRecord),
  definitions: Schema.optional(UnknownRecord),
});

export type JsonSchemaNode = typeof JsonSchemaNode.Type;

const EMPTY_NODE: JsonSchemaNode = {};

export const isReadableJsonSchema = Schema.is(JsonSchemaNode);

const nodeOf = (value: unknown) =>
  Option.getOrElse(Schema.decodeUnknownOption(JsonSchemaNode)(value), () => EMPTY_NODE);

export const jsonSchemaScopeOf = (root: unknown) => {
  const node = nodeOf(root);

  return { defs: { ...node.definitions, ...node.$defs } };
};

const unescapePointer = (segment: string) => segment.replaceAll("~1", "/").replaceAll("~0", "~");

const lookupRef = (scope: JsonSchemaScope, ref: string) =>
  pipe(
    Option.fromNullable(LOCAL_REF.exec(ref)),
    Option.flatMap((match) => Record.get(scope.defs, unescapePointer(match[2] ?? ""))),
  );

const resolveFrom = (scope: JsonSchemaScope, value: unknown, depth: number): JsonSchemaNode => {
  const node = nodeOf(value);

  if (node.$ref === undefined || depth >= REF_DEPTH_MAX) return node;

  const { $ref, ...siblings } = node;
  const target = Option.match(lookupRef(scope, $ref), {
    onNone: () => EMPTY_NODE,
    onSome: (referenced) => resolveFrom(scope, referenced, depth + 1),
  });

  return { ...target, ...siblings };
};

export const resolveJsonSchema = (scope: JsonSchemaScope, value: unknown) =>
  resolveFrom(scope, value, 0);

export const typesOf = (node: JsonSchemaNode) =>
  Array.filter(Array.ensure(node.type ?? []), (type) => type !== "null");

export const isNullNode = (node: JsonSchemaNode) =>
  node.const === null || (node.type === "null" && node.enum === undefined);

const flattenNullable = (scope: JsonSchemaScope, node: JsonSchemaNode) => {
  const branches = Array.filter(
    node.anyOf ?? node.oneOf ?? [],
    (branch) => !isNullNode(resolveJsonSchema(scope, branch)),
  );
  const [single] = branches;

  if (branches.length !== 1 || single === undefined) return node;

  const resolved = resolveJsonSchema(scope, single);

  return {
    ...resolved,
    title: node.title ?? resolved.title,
    description: node.description ?? resolved.description,
    default: node.default ?? resolved.default,
    writeOnly: node.writeOnly ?? resolved.writeOnly,
    format: node.format ?? resolved.format,
  };
};

export const propertyNode = (scope: JsonSchemaScope, value: unknown) =>
  flattenNullable(scope, resolveJsonSchema(scope, value));
