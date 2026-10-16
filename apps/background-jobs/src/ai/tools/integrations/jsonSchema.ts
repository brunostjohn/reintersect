import type { JsonSchemaObject } from "./types";
import { appJsonSchemaWithinBudget } from "@reintersect/effect/services";
import { Array, identity, Match, Option, Predicate, pipe, Record } from "effect";

const REF_INLINE_DEPTH = 8;

const OMITTED_KEYWORDS: ReadonlyArray<string> = [
  "$schema",
  "$id",
  "$comment",
  "$anchor",
  "$ref",
  "$defs",
  "definitions",
];

const DATA_KEYWORDS: ReadonlyArray<string> = ["const", "default", "enum", "examples"];

const NAMED_SCHEMA_KEYWORDS: ReadonlyArray<string> = [
  "properties",
  "patternProperties",
  "dependentSchemas",
];

const LOCAL_REFERENCE = /^#\/(\$defs|definitions)\/([^/]+)$/u;

interface InlineContext {
  readonly root: JsonSchemaObject;
  readonly depth: number;
}

const pointerSegment = (segment: string) =>
  Option.map(Option.liftThrowable(decodeURIComponent)(segment), (decoded) =>
    decoded.replaceAll("~1", "/").replaceAll("~0", "~"),
  );

const referencedDefinition = (reference: unknown, context: InlineContext) =>
  pipe(
    Option.liftPredicate(reference, Predicate.isString),
    Option.flatMap((value) => Option.fromNullable(LOCAL_REFERENCE.exec(value))),
    Option.flatMap(([, keyword = "", segment = ""]) =>
      pipe(
        Record.get(context.root, keyword),
        Option.filter(Predicate.isRecord),
        Option.flatMap((definitions) =>
          Option.flatMap(pointerSegment(segment), (name) => Record.get(definitions, name)),
        ),
      ),
    ),
    Option.filter(Predicate.isRecord),
    Option.filter(() => context.depth > 0),
  );

const inlineValue = (value: unknown, context: InlineContext): unknown =>
  Match.value(value).pipe(
    Match.when(Array.isArray, (items) => Array.map(items, (item) => inlineValue(item, context))),
    Match.when(Predicate.isRecord, (record) => inlineObject(record, context)),
    Match.orElse(identity),
  );

const inlineKeyword = (entry: unknown, keyword: string, context: InlineContext) =>
  Array.contains(DATA_KEYWORDS, keyword) ? entry : inlineSchemaKeyword(entry, keyword, context);

const inlineSchemaKeyword = (entry: unknown, keyword: string, context: InlineContext) =>
  Option.match(
    Option.filter(Option.liftPredicate(entry, Predicate.isRecord), () =>
      Array.contains(NAMED_SCHEMA_KEYWORDS, keyword),
    ),
    {
      onNone: () => inlineValue(entry, context),
      onSome: (named) => Record.map(named, (schema) => inlineValue(schema, context)),
    },
  );

const inlineObject = (schema: JsonSchemaObject, context: InlineContext): JsonSchemaObject => {
  const own = Record.map(
    Record.filter(schema, (_, keyword) => !Array.contains(OMITTED_KEYWORDS, keyword)),
    (entry, keyword) => inlineKeyword(entry, keyword, context),
  );

  return Option.match(Record.get(schema, "$ref"), {
    onNone: () => own,
    onSome: (reference) =>
      Option.match(referencedDefinition(reference, context), {
        onNone: () => own,
        onSome: (definition) => ({
          ...inlineObject(definition, { ...context, depth: context.depth - 1 }),
          ...own,
        }),
      }),
  });
};

export const modelJsonSchema = (schema: unknown): JsonSchemaObject =>
  Option.match(Option.liftPredicate(schema, Predicate.isRecord), {
    onNone: () => ({}),
    onSome: (record) =>
      inlineObject(record, {
        root: record,
        depth: appJsonSchemaWithinBudget(record) ? REF_INLINE_DEPTH : 0,
      }),
  });

interface ObjectSchemaOptions {
  readonly properties: Readonly<Record<string, JsonSchemaObject>>;
  readonly required: ReadonlyArray<string>;
}

export const objectSchema = ({ properties, required }: ObjectSchemaOptions) => ({
  type: "object",
  properties,
  required: [...required],
  additionalProperties: false,
});

export const describedSchema = (schema: JsonSchemaObject, description: string) => ({
  ...schema,
  description,
});
