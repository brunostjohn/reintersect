import type { ConnectorExecuteInputRequest } from "@reintersect/database/agentTranscript";
import type {
  JsonSchemaScope,
  McpInputChoice,
  McpInputChoiceValue,
  McpInputField,
  McpInputFieldBase,
  McpInputSection,
} from "./types";
import { isSensitiveInputField } from "@reintersect/effect/services/mcpInputFields";
import { Array, Match, Option, Predicate, pipe, Record, Schema } from "effect";
import {
  isNullNode,
  isReadableJsonSchema,
  type JsonSchemaNode,
  jsonSchemaScopeOf,
  propertyNode,
  resolveJsonSchema,
  typesOf,
} from "./mcpInputSchema";

const ELICITATION_METHOD = "elicitation/create";

const MULTILINE_MIN_LENGTH = 200;

const EMPTY_SCHEMA = { type: "object", properties: {} };

type InputRequest = ConnectorExecuteInputRequest["requests"][number];

interface FieldSource {
  readonly scope: JsonSchemaScope;
  readonly key: string;
  readonly value: unknown;
  readonly required: boolean;
}

const RequestedFields = Schema.Struct({
  properties: Schema.optional(Schema.Record({ key: Schema.String, value: Schema.Unknown })),
});

const isChoiceValue = (value: unknown): value is McpInputChoiceValue =>
  Predicate.isString(value) || Predicate.isNumber(value) || Predicate.isBoolean(value);

const choiceOf = (value: McpInputChoiceValue, label?: string): McpInputChoice => ({
  id: JSON.stringify(value),
  label: label ?? `${value}`,
  value,
});

const constantChoices = (scope: JsonSchemaScope, node: JsonSchemaNode) =>
  pipe(
    Array.map(node.anyOf ?? node.oneOf ?? [], (branch) => resolveJsonSchema(scope, branch)),
    Array.filter((branch) => !isNullNode(branch)),
    Option.liftPredicate(Array.every((branch) => isChoiceValue(branch.const))),
    Option.map(
      Array.filterMap((branch) =>
        Option.map(Option.liftPredicate(branch.const, isChoiceValue), (value) =>
          choiceOf(value, branch.title),
        ),
      ),
    ),
  );

const choicesOf = (scope: JsonSchemaScope, node: JsonSchemaNode) =>
  pipe(
    Option.fromNullable(node.enum),
    Option.orElse(() => Option.map(Option.liftPredicate(node.const, isChoiceValue), Array.of)),
    Option.map((values) =>
      Array.map(Array.filter(values, isChoiceValue), (value) => choiceOf(value)),
    ),
    Option.orElse(() => constantChoices(scope, node)),
    Option.filter(Array.isNonEmptyReadonlyArray),
  );

const textInitial = (value: unknown) =>
  Predicate.isString(value) || Predicate.isNumber(value) ? `${value}` : "";

const typedField = (node: JsonSchemaNode, base: McpInputFieldBase) => {
  const types = typesOf(node);
  const secret = node.writeOnly === true || node.format === "password";

  if (types.length !== 1 || secret) return Option.none<McpInputField>();

  return Match.value(types[0]).pipe(
    Match.when("string", () =>
      Option.some<McpInputField>({
        ...base,
        kind: "text",
        multiline: (node.maxLength ?? 0) > MULTILINE_MIN_LENGTH,
        initial: textInitial(node.default),
      }),
    ),
    Match.when(Match.is("number", "integer"), (type) =>
      Option.some<McpInputField>({
        ...base,
        kind: "number",
        integer: type === "integer",
        initial: textInitial(node.default),
      }),
    ),
    Match.when("boolean", () =>
      Option.some<McpInputField>({ ...base, kind: "boolean", initial: node.default === true }),
    ),
    Match.orElse(() => Option.none<McpInputField>()),
  );
};

const fieldOf = ({ scope, key, value, required }: FieldSource) => {
  const node = propertyNode(scope, value);
  const base = { key, label: node.title ?? key, description: node.description, required };

  return Option.match(choicesOf(scope, node), {
    onNone: () => typedField(node, base),
    onSome: (choices) =>
      Option.some<McpInputField>({
        ...base,
        kind: "choice",
        choices,
        initial: Option.getOrUndefined(
          Option.map(
            Array.findFirst(choices, (choice) => choice.value === node.default),
            (choice) => choice.id,
          ),
        ),
      }),
  });
};

const formOf = (schema: unknown) => {
  if (!isReadableJsonSchema(schema)) return Option.none<readonly McpInputField[]>();

  const scope = jsonSchemaScopeOf(schema);
  const root = resolveJsonSchema(scope, schema);
  const required = root.required ?? [];
  const fields = Array.filterMap(Record.toEntries(root.properties ?? {}), ([key, value]) =>
    fieldOf({ scope, key, value, required: Array.contains(required, key) }),
  );

  return Option.liftPredicate(fields, (found) =>
    Array.every(required, (key) => Array.some(found, (field) => field.key === key)),
  );
};

const asksForSecrets = (request: InputRequest) =>
  Option.exists(
    Schema.decodeUnknownOption(RequestedFields)(request.requestedSchema),
    ({ properties = {} }) =>
      Array.some(Record.toEntries(properties), ([name, field]) =>
        isSensitiveInputField(name, field),
      ),
  );

const sectionOf = (request: InputRequest) =>
  request.method === ELICITATION_METHOD && !asksForSecrets(request)
    ? Option.map(
        formOf(request.requestedSchema ?? EMPTY_SCHEMA),
        (fields): McpInputSection => ({ key: request.key, message: request.message, fields }),
      )
    : Option.none();

export const inputSectionsOf = (request: ConnectorExecuteInputRequest) =>
  Option.all(Array.map(request.requests, sectionOf));
