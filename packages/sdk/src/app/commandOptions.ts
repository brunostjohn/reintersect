import type { CommandOptionSchemas, ManifestCommandOption } from "./commandTypes";
import type { ReintersectAppHandlerFailedError, ReintersectAppSchemaRejectedError } from "./errors";
import type { ReintersectSchema } from "./schemaTypes";
import { Array, Effect, Match, Option, Predicate, Record, Schema } from "effect";
import { optionField } from "./commandOptionShapes";
import { acceptsUndefinedSync, validateWith } from "./handlers";
import { jsonSchemaOf, requireSchema } from "./schemaRuntime";

const JsonRecordSchema = Schema.Record({ key: Schema.String, value: Schema.Unknown });

const ObjectJsonSchema = Schema.Struct({
  properties: JsonRecordSchema,
  required: Schema.optionalWith(Schema.Array(Schema.String), { default: () => [] }),
  $defs: Schema.optional(JsonRecordSchema),
  definitions: Schema.optional(JsonRecordSchema),
});

const RefSchema = Schema.Struct({
  $ref: Schema.TemplateLiteralParser(
    "#/",
    Schema.Literal("$defs", "definitions"),
    "/",
    Schema.String,
  ),
});

const PickedSchema = Schema.Union(
  Schema.Struct({ kind: Schema.Literal("member"), memberId: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("circle"), circleId: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("appObject"), id: Schema.String }),
);

type OptionsParse = (
  values: unknown,
) => Effect.Effect<unknown, ReintersectAppSchemaRejectedError | ReintersectAppHandlerFailedError>;

export interface CommandOptionsSpec {
  readonly fields: ReadonlyArray<ManifestCommandOption>;
  readonly parse: OptionsParse;
}

type Field = ReturnType<typeof optionField>;

const resolved = (json: unknown, definitions: Readonly<Record<string, unknown>>) =>
  Option.match(Schema.decodeUnknownOption(RefSchema)(json), {
    onNone: () => json,
    onSome: ({ $ref: [, , , name] }) => definitions[name] ?? json,
  });

const objectFields = (label: string, schema: ReintersectSchema) => {
  const json = Option.getOrThrowWith(
    Schema.decodeUnknownOption(ObjectJsonSchema)(jsonSchemaOf(schema, `${label} options`)),
    () => new TypeError(`${label} options must be an object schema.`),
  );
  const definitions = { ...json.definitions, ...json.$defs };

  return Array.map(Record.toEntries(json.properties), ([name, property]) =>
    optionField({
      label,
      name,
      json: resolved(property, definitions),
      required: json.required.includes(name),
    }),
  );
};

const recordFields = (label: string, schemas: CommandOptionSchemas) =>
  Array.map(Record.toEntries(schemas), ([name, schema]) =>
    optionField({
      label,
      name,
      json: jsonSchemaOf(schema, `${label} option "${name}"`),
      required: !acceptsUndefinedSync(schema),
    }),
  );

const pickedId = (value: unknown) =>
  Option.match(Schema.decodeUnknownOption(PickedSchema)(value), {
    onNone: () => value,
    onSome: (picked) =>
      Match.value(picked).pipe(
        Match.when({ kind: "member" }, ({ memberId }) => memberId),
        Match.when({ kind: "circle" }, ({ circleId }) => circleId),
        Match.when({ kind: "appObject" }, ({ id }) => id),
        Match.exhaustive,
      ),
  });

const withIds = (fields: ReadonlyArray<Field>) => {
  const idFields = Array.filterMap(fields, ({ deliversId, option }) =>
    Option.liftPredicate(option.name, () => deliversId),
  );

  return (values: unknown) =>
    Predicate.isRecord(values)
      ? Record.map(values, (value, key) => (idFields.includes(key) ? pickedId(value) : value))
      : values;
};

const specOf = (fields: ReadonlyArray<Field>, validate: OptionsParse): CommandOptionsSpec => {
  const ids = withIds(fields);

  return {
    fields: Array.map(fields, ({ option }) => option),
    parse: (values) => validate(ids(values)),
  };
};

const validateRecord =
  (schemas: CommandOptionSchemas): OptionsParse =>
  (values) =>
    Effect.map(
      Effect.all(
        Record.map(schemas, (schema, key) =>
          validateWith(schema, Predicate.isRecord(values) ? values[key] : undefined, "options"),
        ),
      ),
      Record.filter(Predicate.isNotUndefined),
    );

export const commandOptionsOf = (label: string, options: unknown): CommandOptionsSpec =>
  Match.value(options).pipe(
    Match.when(Predicate.isUndefined, () => specOf([], Effect.succeed)),
    Match.when(Predicate.hasProperty("~standard"), (schema) => {
      const object = requireSchema(schema, `${label} options`);

      return specOf(objectFields(label, object), (values) =>
        validateWith(object, values, "options"),
      );
    }),
    Match.when(Predicate.isRecord, (record) => {
      const schemas = Record.map(record, (schema, name) =>
        requireSchema(schema, `${label} option "${name}"`),
      );

      return specOf(recordFields(label, schemas), validateRecord(schemas));
    }),
    Match.orElse(() => {
      throw new TypeError(`${label} options must be an object schema or a record of schemas.`);
    }),
  );
