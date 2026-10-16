import type {
  IntegrationBlockDefinition,
  IntegrationBlockJsonObject,
  IntegrationBlockManifestAction,
} from "./types";
import { Array, Effect, Option, Record, Schema } from "effect";
import { type AppJsonSchemaIssue, validateAgainstJsonSchema } from "#services/apps/jsonSchema";
import { jsonBytes } from "./clock";
import {
  INTEGRATION_BLOCK_INPUT_MAX_BYTES,
  INTEGRATION_BLOCK_PROPS_MAX_BYTES,
  INTEGRATION_BLOCK_STATE_MAX_BYTES,
} from "./constants";
import {
  IntegrationBlockInputInvalidError,
  IntegrationBlockPropsInvalidError,
  IntegrationBlockStateInvalidError,
} from "./errors";

const INPUT_HANDLE_PREFIX = "i:";

const SchemaPropertiesSchema = Schema.Struct({
  properties: Schema.Record({ key: Schema.String, value: Schema.Unknown }),
});

interface ValueFailure {
  readonly reason: "tooLarge" | "invalid";
  readonly issues: ReadonlyArray<AppJsonSchemaIssue>;
}

interface CheckValueOptions {
  readonly schema: Option.Option<unknown>;
  readonly value: unknown;
  readonly maxBytes: number;
}

const schemaFailure = (schema: unknown, value: unknown): Option.Option<ValueFailure> =>
  Array.match(validateAgainstJsonSchema({ schema, value }), {
    onEmpty: () => Option.none(),
    onNonEmpty: (issues) => Option.some({ reason: "invalid", issues }),
  });

const valueFailure = ({
  schema,
  value,
  maxBytes,
}: CheckValueOptions): Option.Option<ValueFailure> =>
  jsonBytes(value) > maxBytes
    ? Option.some({ reason: "tooLarge", issues: [] })
    : Option.flatMap(schema, (jsonSchema) => schemaFailure(jsonSchema, value));

export const assertBlockProps = (
  definition: IntegrationBlockDefinition,
  props: IntegrationBlockJsonObject,
) =>
  Option.match(
    valueFailure({
      schema: Option.fromNullable(definition.props),
      value: props,
      maxBytes: INTEGRATION_BLOCK_PROPS_MAX_BYTES,
    }),
    {
      onNone: () => Effect.void,
      onSome: (failure) => Effect.fail(new IntegrationBlockPropsInvalidError(failure)),
    },
  );

export const assertBlockState = (
  definition: IntegrationBlockDefinition,
  state: IntegrationBlockJsonObject,
) =>
  Option.match(
    valueFailure({
      schema: Option.fromNullable(definition.state),
      value: state,
      maxBytes: INTEGRATION_BLOCK_STATE_MAX_BYTES,
    }),
    {
      onNone: () => Effect.void,
      onSome: (failure) => Effect.fail(new IntegrationBlockStateInvalidError(failure)),
    },
  );

const schemaKeyFor = (properties: { readonly [name: string]: unknown }, input: string) =>
  Record.has(properties, input) || !input.startsWith(INPUT_HANDLE_PREFIX)
    ? input
    : input.slice(INPUT_HANDLE_PREFIX.length);

const inputForSchema = (schema: unknown, input: IntegrationBlockJsonObject) =>
  Option.match(Schema.decodeUnknownOption(SchemaPropertiesSchema)(schema), {
    onNone: () => input,
    onSome: ({ properties }) =>
      Record.fromEntries(
        Array.map(Record.toEntries(input), ([key, value]) => [
          schemaKeyFor(properties, key),
          value,
        ]),
      ),
  });

export const assertActionInput = (
  action: Option.Option<IntegrationBlockManifestAction>,
  input: Option.Option<IntegrationBlockJsonObject>,
) => {
  const schema = Option.flatMap(action, (declared) => Option.fromNullable(declared.input));
  const failure = Option.flatMap(input, (values) =>
    valueFailure({
      schema,
      value: Option.match(schema, {
        onNone: () => values,
        onSome: (declared) => inputForSchema(declared, values),
      }),
      maxBytes: INTEGRATION_BLOCK_INPUT_MAX_BYTES,
    }),
  );

  return Option.match(failure, {
    onNone: () => Effect.void,
    onSome: (invalid) => Effect.fail(new IntegrationBlockInputInvalidError(invalid)),
  });
};

export const actionArgsIssues = (
  action: IntegrationBlockManifestAction,
  args: IntegrationBlockJsonObject,
) =>
  Option.match(Option.fromNullable(action.args), {
    onNone: () => [],
    onSome: (schema) => validateAgainstJsonSchema({ schema, value: args }),
  });
