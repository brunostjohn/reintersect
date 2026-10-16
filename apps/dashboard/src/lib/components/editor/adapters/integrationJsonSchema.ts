import {
  measureReintersectAppJsonSchema,
  REINTERSECT_APP_JSON_SCHEMA_BUDGET,
} from "@reintersect/api/apps";
import { Array, Either, Option, Predicate, pipe, Record, Schema } from "effect";

const REF_DEPTH_MAX = 16;

const LOCAL_REF = /^#\/(\$defs|definitions)\/(.+)$/u;

const UnknownRecord = Schema.Record({ key: Schema.String, value: Schema.Unknown });

const JsonSchemaNodeSchema = Schema.Struct({
  $ref: Schema.optional(Schema.String),
  type: Schema.optional(Schema.Union(Schema.String, Schema.Array(Schema.String))),
  title: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  enum: Schema.optional(Schema.Array(Schema.Unknown)),
  const: Schema.optional(Schema.Unknown),
  default: Schema.optional(Schema.Unknown),
  examples: Schema.optional(Schema.Array(Schema.Unknown)),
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

export type JsonSchemaNode = typeof JsonSchemaNodeSchema.Type;

export interface JsonSchemaScope {
  readonly defs: Record<string, unknown>;
}

const decodeNode = Schema.decodeUnknownOption(JsonSchemaNodeSchema);

const EMPTY_NODE: JsonSchemaNode = {};

export const readableJsonSchema = (schema: unknown) =>
  Option.as(
    Either.getRight(measureReintersectAppJsonSchema(schema, REINTERSECT_APP_JSON_SCHEMA_BUDGET)),
    schema,
  );

const unescapePointer = (segment: string) => segment.replaceAll("~1", "/").replaceAll("~0", "~");

export const jsonSchemaScopeOf = (root: unknown): JsonSchemaScope => {
  const node = Option.getOrElse(decodeNode(root), () => EMPTY_NODE);

  return { defs: { ...node.definitions, ...node.$defs } };
};

const lookupRef = (scope: JsonSchemaScope, ref: string) =>
  pipe(
    Option.fromNullable(LOCAL_REF.exec(ref)),
    Option.flatMap((match) => Record.get(scope.defs, unescapePointer(match[2] ?? ""))),
  );

const resolveFrom = (scope: JsonSchemaScope, value: unknown, depth: number): JsonSchemaNode => {
  const node = Option.getOrElse(decodeNode(value), () => EMPTY_NODE);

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

const isNullBranch = (scope: JsonSchemaScope, branch: unknown) =>
  isNullNode(resolveJsonSchema(scope, branch));

export const flattenNullable = (scope: JsonSchemaScope, node: JsonSchemaNode): JsonSchemaNode => {
  const branches = Array.filter(
    node.anyOf ?? node.oneOf ?? [],
    (branch) => !isNullBranch(scope, branch),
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

const sampleOf = (node: JsonSchemaNode) =>
  pipe(
    Option.fromNullable(node.default),
    Option.orElse(() => Option.fromNullable(node.examples?.[0])),
    Option.orElse(() => Option.fromNullable(node.const)),
  );

interface FixtureProps {
  readonly props: Record<string, unknown>;
  readonly complete: boolean;
}

const objectFixture = (
  scope: JsonSchemaScope,
  node: JsonSchemaNode,
  depth: number,
): FixtureProps => {
  const entries = Array.filterMap(Record.toEntries(node.properties ?? {}), ([key, value]) => {
    const property = propertyNode(scope, value);
    const nested =
      depth < REF_DEPTH_MAX && Array.contains(typesOf(property), "object") && property.properties
        ? Option.some(objectFixture(scope, property, depth + 1))
        : Option.none();
    const sample = Option.orElse(sampleOf(property), () =>
      Option.flatMap(nested, (fixture) =>
        Option.liftPredicate(fixture.props, () => !Record.isEmptyRecord(fixture.props)),
      ),
    );

    return Option.map(sample, (present) => [key, present] as const);
  });
  const props = Record.fromEntries(entries);

  return { props, complete: Array.every(node.required ?? [], (key) => Record.has(props, key)) };
};

const UNREADABLE_FIXTURE: FixtureProps = { props: {}, complete: false };

export const fixturePropsOf = (schema: unknown): FixtureProps =>
  Option.match(readableJsonSchema(schema), {
    onNone: () => UNREADABLE_FIXTURE,
    onSome: (readable) => {
      const scope = jsonSchemaScopeOf(readable);
      const root = resolveJsonSchema(scope, readable);

      return Option.match(Option.filter(sampleOf(root), Predicate.isRecord), {
        onSome: (props) => ({ props, complete: true }),
        onNone: () => objectFixture(scope, root, 0),
      });
    },
  });
