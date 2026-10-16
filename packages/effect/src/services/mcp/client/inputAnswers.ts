import type { McpInputRequest } from "./errors";
import { Array, Either, Match, Option, Predicate, pipe, Record, Schema } from "effect";
import { MCP_INPUT_ANSWER_MAX_CHARS } from "./constants";
import { McpInputRequestSchema } from "./errors";
import { isSensitiveInputField } from "./inputRequired";

export const McpInputRequestRecord = Schema.Struct({
  requestId: Schema.String,
  memberId: Schema.String,
  organizationId: Schema.String,
  conversationId: Schema.String,
  toolCallId: Schema.String,
  connectorId: Schema.String,
  requests: Schema.Array(McpInputRequestSchema),
  createdAt: Schema.Number,
  expiresAt: Schema.Number,
});
export type McpInputRequestRecord = typeof McpInputRequestRecord.Type;

export const McpInputAnswerValue = Schema.Union(Schema.String, Schema.Number, Schema.Boolean);
export type McpInputAnswerValue = typeof McpInputAnswerValue.Type;

export const McpInputAnswerContent = Schema.Record({
  key: Schema.String,
  value: McpInputAnswerValue,
});
export type McpInputAnswerContent = typeof McpInputAnswerContent.Type;

export const McpInputAnswers = Schema.Record({ key: Schema.String, value: McpInputAnswerContent });
export type McpInputAnswers = typeof McpInputAnswers.Type;

export const McpInputResolution = Schema.Union(
  Schema.TaggedStruct("Answered", { answers: McpInputAnswers }),
  Schema.TaggedStruct("Declined", {}),
  Schema.TaggedStruct("Expired", {}),
);
export type McpInputResolution = typeof McpInputResolution.Type;

export const McpInputAnswerProblem = Schema.Literal(
  "missing",
  "unexpected",
  "type",
  "range",
  "choice",
  "sensitive",
);
export type McpInputAnswerProblem = typeof McpInputAnswerProblem.Type;

export const McpInputAnswerIssue = Schema.Struct({
  key: Schema.String,
  field: Schema.String,
  problem: McpInputAnswerProblem,
});
export type McpInputAnswerIssue = typeof McpInputAnswerIssue.Type;

const RequestedFieldsSchema = Schema.Struct({
  properties: Schema.optional(Schema.Record({ key: Schema.String, value: Schema.Unknown })),
  required: Schema.optional(Schema.Array(Schema.String)),
});

const RequestedFieldSchema = Schema.Struct({
  type: Schema.optional(Schema.String),
  enum: Schema.optional(Schema.Array(Schema.Unknown)),
  oneOf: Schema.optional(Schema.Array(Schema.Struct({ const: Schema.Unknown }))),
  minLength: Schema.optional(Schema.Number),
  maxLength: Schema.optional(Schema.Number),
  minimum: Schema.optional(Schema.Number),
  maximum: Schema.optional(Schema.Number),
});

type RequestedField = typeof RequestedFieldSchema.Type;

const NO_FIELDS: typeof RequestedFieldsSchema.Type = {};

const requestedFieldsOf = (request: McpInputRequest) =>
  Option.getOrElse(
    Schema.decodeUnknownOption(RequestedFieldsSchema)(request.requestedSchema),
    () => NO_FIELDS,
  );

const fieldOf = (field: unknown) =>
  Option.getOrElse(
    Schema.decodeUnknownOption(RequestedFieldSchema)(field),
    (): RequestedField => ({}),
  );

const choicesOf = (field: RequestedField) =>
  Option.orElse(Option.fromNullable(field.enum), () =>
    Option.map(
      Option.fromNullable(field.oneOf),
      Array.map((choice) => choice.const),
    ),
  );

const outside = (value: number, minimum?: number, maximum?: number) =>
  (minimum !== undefined && value < minimum) || (maximum !== undefined && value > maximum);

const textProblem = (field: RequestedField, value: string) =>
  outside(
    value.length,
    field.minLength,
    Math.min(field.maxLength ?? Infinity, MCP_INPUT_ANSWER_MAX_CHARS),
  )
    ? Option.some<McpInputAnswerProblem>("range")
    : Option.none();

const numberProblem = (field: RequestedField, value: number, integer: boolean) => {
  if (!Number.isFinite(value) || (integer && !Number.isInteger(value))) {
    return Option.some<McpInputAnswerProblem>("type");
  }

  return outside(value, field.minimum, field.maximum)
    ? Option.some<McpInputAnswerProblem>("range")
    : Option.none();
};

const typedProblem = (field: RequestedField, value: McpInputAnswerValue) =>
  Match.value(field.type).pipe(
    Match.when("string", () =>
      Predicate.isString(value) ? textProblem(field, value) : Option.some("type" as const),
    ),
    Match.whenOr("number", "integer", (type) =>
      Predicate.isNumber(value)
        ? numberProblem(field, value, type === "integer")
        : Option.some("type" as const),
    ),
    Match.when("boolean", () =>
      Predicate.isBoolean(value) ? Option.none() : Option.some("type" as const),
    ),
    Match.orElse(() => Option.some("type" as const)),
  );

const valueProblem = (field: RequestedField, value: McpInputAnswerValue) =>
  Option.match(choicesOf(field), {
    onSome: (choices) =>
      Array.contains(choices, value) ? Option.none() : Option.some<McpInputAnswerProblem>("choice"),
    onNone: () => typedProblem(field, value),
  });

const requestIssues = (request: McpInputRequest, content: McpInputAnswerContent) => {
  const { properties = {}, required = [] } = requestedFieldsOf(request);
  const issue = (field: string, problem: McpInputAnswerProblem): McpInputAnswerIssue => ({
    key: request.key,
    field,
    problem,
  });

  return [
    ...Array.filterMap(Record.toEntries(properties), ([name, field]) =>
      isSensitiveInputField(name, field) ? Option.some(issue(name, "sensitive")) : Option.none(),
    ),
    ...Array.filterMap(required, (name) =>
      Record.has(content, name) ? Option.none() : Option.some(issue(name, "missing")),
    ),
    ...Array.filterMap(Record.toEntries(content), ([name, value]) =>
      Option.match(Record.get(properties, name), {
        onNone: () => Option.some(issue(name, "unexpected")),
        onSome: (field) =>
          Option.map(valueProblem(fieldOf(field), value), (problem) => issue(name, problem)),
      }),
    ),
  ];
};

export interface ValidateMcpInputAnswersOptions {
  readonly requests: ReadonlyArray<McpInputRequest>;
  readonly answers: McpInputAnswers;
}

export const validateMcpInputAnswers = ({ requests, answers }: ValidateMcpInputAnswersOptions) => {
  const keys = Array.map(requests, ({ key }) => key);
  const issues = [
    ...Array.filterMap(Record.keys(answers), (key) =>
      Array.contains(keys, key)
        ? Option.none()
        : Option.some<McpInputAnswerIssue>({ key, field: "", problem: "unexpected" }),
    ),
    ...Array.flatMap(requests, (request) =>
      requestIssues(
        request,
        Option.getOrElse(Record.get(answers, request.key), () => ({})),
      ),
    ),
  ];

  return Array.isNonEmptyReadonlyArray(issues) ? Either.left(issues) : Either.right(answers);
};

export const mcpInputResponsesOf = (
  requests: ReadonlyArray<McpInputRequest>,
  resolution: Exclude<McpInputResolution, { readonly _tag: "Expired" }>,
) =>
  Record.fromEntries(
    Array.map(requests, ({ key }) =>
      Match.value(resolution).pipe(
        Match.tag(
          "Answered",
          ({ answers }) =>
            [
              key,
              {
                action: "accept" as const,
                content: Option.getOrElse(Record.get(answers, key), () => ({})),
              },
            ] as const,
        ),
        Match.tag("Declined", () => [key, { action: "decline" as const }] as const),
        Match.exhaustive,
      ),
    ),
  );

export const mcpInputFieldCount = (answers: McpInputAnswers) =>
  pipe(
    Record.values(answers),
    Array.map(Record.size),
    Array.reduce(0, (sum, count) => sum + count),
  );
