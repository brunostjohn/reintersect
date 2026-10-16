import type { JsonSchema } from "./jsonSchema";
import type { SampleMode } from "./types";
import { Array, Match, Option, Predicate, pipe, Record, Schema } from "effect";
import { propertiesOf, requiredOf, resolveSchema, schemaList } from "./jsonSchema";

interface SampleContext {
  readonly root: JsonSchema;
  readonly mode: SampleMode;
  readonly depth: number;
  readonly key: Option.Option<string>;
}

const MAX_SAMPLE_DEPTH = 8;

const ID_KEY = /^ids?$|^(?<stem>.+?)(?:Ids?|_ids?)$/u;

const URL_KEY = /^(?:url|href|link)$|(?:Url|Href|Link|_url)$/u;

const EMAIL_KEY = /^email$|Email$|_email$/u;

const FORMAT_SAMPLES: Readonly<Record<string, string>> = {
  "date-time": "2026-01-15T09:30:00.000Z",
  date: "2026-01-15",
  time: "09:30:00",
  duration: "PT1H",
  email: "ada@example.com",
  uri: "https://example.com/items/1",
  url: "https://example.com/items/1",
  "uri-reference": "https://example.com/items/1",
  uuid: "4f9c2a1e-8d3b-4c5e-9f7a-1b2c3d4e5f60",
  hostname: "example.com",
  ipv4: "192.0.2.1",
  ipv6: "2001:db8::1",
};

const NumberSchema = Schema.Number;

const numberKeyword = (schema: JsonSchema, key: string) =>
  Schema.decodeUnknownOption(NumberSchema)(schema[key]);

const keyedSample = (key: string) =>
  Match.value(key).pipe(
    Match.when(
      (name) => ID_KEY.test(name),
      (name) => `${(ID_KEY.exec(name)?.groups?.stem ?? "item").toLowerCase()}_1`,
    ),
    Match.when(
      (name) => URL_KEY.test(name),
      () => FORMAT_SAMPLES.uri,
    ),
    Match.when(
      (name) => EMAIL_KEY.test(name),
      () => FORMAT_SAMPLES.email,
    ),
    Match.option,
  );

const stringSample = (schema: JsonSchema, { key, mode }: SampleContext) => {
  const base = pipe(
    Option.fromNullable(schema.format),
    Option.filter(Predicate.isString),
    Option.flatMap((format) => Option.fromNullable(FORMAT_SAMPLES[format])),
    Option.orElse(() => Option.flatMap(key, keyedSample)),
    Option.getOrElse(() => (mode === "full" ? "Sample text" : "sample")),
  );
  const minLength = Option.getOrElse(numberKeyword(schema, "minLength"), () => 0);
  const maxLength = Option.getOrElse(numberKeyword(schema, "maxLength"), () => base.length);

  return base.padEnd(minLength, "x").slice(0, Math.max(minLength, maxLength));
};

const numberSample = (schema: JsonSchema) => {
  const step = schema.type === "integer" ? 1 : 0.5;
  const lower = Option.firstSomeOf([
    numberKeyword(schema, "minimum"),
    Option.map(numberKeyword(schema, "exclusiveMinimum"), (minimum) => minimum + step),
  ]);
  const upper = Option.firstSomeOf([
    numberKeyword(schema, "maximum"),
    Option.map(numberKeyword(schema, "exclusiveMaximum"), (maximum) => maximum - step),
  ]);
  const value = Option.getOrElse(
    Option.orElse(lower, () => Option.map(upper, (maximum) => Math.min(maximum, 1))),
    () => 1,
  );

  return Option.match(numberKeyword(schema, "multipleOf"), {
    onNone: () => value,
    onSome: (multiple) => Math.ceil(value / multiple) * multiple,
  });
};

const typeOf = (schema: JsonSchema, mode: SampleMode) =>
  pipe(
    Schema.decodeUnknownOption(Schema.Array(Schema.String))(schema.type),
    Option.flatMap((types) =>
      mode === "minimal" ? Array.head(types) : Array.findFirst(types, (type) => type !== "null"),
    ),
    Option.orElse(() => Option.filter(Option.fromNullable(schema.type), Predicate.isString)),
  );

const arraySample = (schema: JsonSchema, context: SampleContext) => {
  const minimum = Option.getOrElse(numberKeyword(schema, "minItems"), () => 0);
  const count = Math.max(minimum, context.mode === "full" ? 1 : 0);
  const items = Option.getOrElse(
    Schema.decodeUnknownOption(Schema.Record({ key: Schema.String, value: Schema.Unknown }))(
      schema.items,
    ),
    (): JsonSchema => ({}),
  );
  const prefix = schemaList(schema.prefixItems);

  return Option.all([
    ...Array.map(prefix, (item) => sampleWith(item, context)),
    ...Array.makeBy(Math.max(0, count - prefix.length), () => sampleWith(items, context)),
  ]);
};

const objectSample = (schema: JsonSchema, context: SampleContext) => {
  const required = requiredOf(context.root, schema);
  const included = Record.filter(
    propertiesOf(context.root, schema),
    (_property, key) => context.mode === "full" || required.includes(key),
  );

  return Option.all(
    Record.map(included, (property, key) =>
      sampleWith(property, { ...context, key: Option.some(key) }),
    ),
  );
};

const variantSample = (variants: ReadonlyArray<JsonSchema>, context: SampleContext) =>
  Array.findFirst(
    context.mode === "full"
      ? Array.filter(variants, (variant) => variant.type !== "null")
      : variants,
    (variant) => sampleWith(variant, context),
  );

const mergedSample = (parts: ReadonlyArray<JsonSchema>, context: SampleContext) =>
  Option.map(Option.all(Array.map(parts, (part) => sampleWith(part, context))), (samples) =>
    Object.assign({}, ...Array.filter(samples, Predicate.isRecord)),
  );

const typedSample = (schema: JsonSchema, context: SampleContext): Option.Option<unknown> =>
  Match.value(
    Option.getOrElse(typeOf(schema, context.mode), () =>
      schema.properties === undefined ? "any" : "object",
    ),
  ).pipe(
    Match.when("string", () => Option.some(stringSample(schema, context))),
    Match.whenOr("number", "integer", () => Option.some(numberSample(schema))),
    Match.when("boolean", () => Option.some(context.mode === "full")),
    Match.when("null", () => Option.some(null)),
    Match.when("array", () => arraySample(schema, context)),
    Match.when("object", () => objectSample(schema, context)),
    Match.orElse(() => Option.some<unknown>("sample")),
  );

const sampleWith = (schema: JsonSchema, context: SampleContext): Option.Option<unknown> => {
  const resolved = resolveSchema(context.root, schema);
  const next = { ...context, depth: context.depth + 1 };
  const variants = [...schemaList(resolved.anyOf), ...schemaList(resolved.oneOf)];
  const enumValues = Schema.decodeUnknownOption(Schema.NonEmptyArray(Schema.Unknown))(
    resolved.enum,
  );

  if (context.depth > MAX_SAMPLE_DEPTH) return Option.none();
  if ("const" in resolved) return Option.some(resolved.const);
  if (Option.isSome(enumValues)) return Option.some(enumValues.value[0]);
  if (context.mode === "minimal" && "default" in resolved) return Option.some(resolved.default);
  if (Array.isNonEmptyReadonlyArray(variants)) return variantSample(variants, next);
  if (Array.isNonEmptyReadonlyArray(schemaList(resolved.allOf))) {
    return mergedSample(schemaList(resolved.allOf), next);
  }
  return typedSample(resolved, next);
};

export const sampleOf = (root: JsonSchema, mode: SampleMode) =>
  sampleWith(root, { root, mode, depth: 0, key: Option.none() });

export const sampleIn = (root: JsonSchema, schema: JsonSchema, mode: SampleMode) =>
  sampleWith(schema, { root, mode, depth: 0, key: Option.none() });
