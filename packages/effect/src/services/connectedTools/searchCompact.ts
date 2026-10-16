import type { JsonSchema } from "#services/connectedTools/types";
import { Array, Option, pipe, Record, Schema } from "effect";
import { compactDescription } from "./catalogDocuments";

const PROPERTY_DESCRIPTION_MAX_CHARS = 120;

const ENUM_MAX_VALUES = 12;

const MAX_NESTED_DEPTH = 2;

const Primitive = Schema.Union(Schema.String, Schema.Number, Schema.Boolean, Schema.Null);

const SchemaNode = Schema.Struct({
  type: Schema.optional(Schema.Union(Schema.String, Schema.Array(Schema.String))),
  description: Schema.optional(Schema.String),
  enum: Schema.optional(Schema.Array(Schema.Unknown)),
  format: Schema.optional(Schema.String),
  default: Schema.optional(Primitive),
  required: Schema.optional(Schema.Array(Schema.String)),
  properties: Schema.optional(Schema.Record({ key: Schema.String, value: Schema.Unknown })),
  items: Schema.optional(Schema.Unknown),
  anyOf: Schema.optional(Schema.Array(Schema.Unknown)),
  oneOf: Schema.optional(Schema.Array(Schema.Unknown)),
});

type SchemaNode = typeof SchemaNode.Type;

const field = <A>(key: string, value: Option.Option<A>) =>
  Option.match(value, { onNone: () => ({}), onSome: (present) => ({ [key]: present }) });

const compactUnknown = (value: unknown, depth: number): JsonSchema =>
  pipe(
    Schema.decodeUnknownOption(SchemaNode)(value),
    Option.map((node) => compactNode(node, depth)),
    Option.getOrElse((): JsonSchema => ({})),
  );

const nested = (depth: number) => Option.liftPredicate(depth, (level) => level < MAX_NESTED_DEPTH);

const compactNode = (node: SchemaNode, depth: number): JsonSchema => ({
  ...field("type", Option.fromNullable(node.type)),
  ...field(
    "description",
    Option.map(Option.fromNullable(node.description), (text) =>
      compactDescription(text, PROPERTY_DESCRIPTION_MAX_CHARS),
    ),
  ),
  ...field("enum", Option.map(Option.fromNullable(node.enum), Array.take(ENUM_MAX_VALUES))),
  ...field("format", Option.fromNullable(node.format)),
  ...field("default", Option.fromNullable(node.default)),
  ...field(
    "required",
    Option.flatMap(nested(depth), () => Option.fromNullable(node.required)),
  ),
  ...field(
    "properties",
    Option.flatMap(nested(depth), () =>
      Option.map(Option.fromNullable(node.properties), (properties) =>
        Record.map(properties, (child) => compactUnknown(child, depth + 1)),
      ),
    ),
  ),
  ...field(
    "items",
    Option.flatMap(nested(depth), () =>
      Option.map(Option.fromNullable(node.items), (items) => compactUnknown(items, depth + 1)),
    ),
  ),
  ...field(
    "anyOf",
    Option.map(Option.fromNullable(node.anyOf), (members) =>
      Array.map(members, (member) => compactUnknown(member, depth + 1)),
    ),
  ),
  ...field(
    "oneOf",
    Option.map(Option.fromNullable(node.oneOf), (members) =>
      Array.map(members, (member) => compactUnknown(member, depth + 1)),
    ),
  ),
});

export const compactInputSchema = (schema: JsonSchema) => compactUnknown(schema, 0);
