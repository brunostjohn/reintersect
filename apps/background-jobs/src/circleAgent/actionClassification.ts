import type { ToolCallOutcome } from "./ledgerRun";
import type {
  ActionTarget,
  ClassifiedConnectionItem,
  FinishedActionOutcome,
  LedgerMemoryKind,
  StartedConnectionItem,
} from "./ledgerTypes";
import type { CircleAgentFailureCategory } from "./turnTypes";
import { Array, Cause, Either, Match, Option, Predicate, pipe, Schema } from "effect";

const READ_SLUG_PATTERN = /_(GET|LIST|SEARCH|FETCH|FIND|READ|RETRIEVE|QUERY)(_|$)/;

const MCP_SLUG_PATTERN = /^mcp_(.+?)__/;

const URL_KEYS = ["url", "html_url", "web_url", "permalink"];

const REF_KEYS = ["id", "identifier", "key", "number"];

const INTERNAL_TOOL_FAILURE_PATTERN = /internal Reintersect error/i;

const CATEGORY_PATTERNS: ReadonlyArray<readonly [CircleAgentFailureCategory, RegExp]> = [
  [
    "no_permission",
    /\b403\b|forbidden|permission|not permitted|access denied|not authori[sz]ed to|insufficient[_ ](?:scope|privilege)|missing[_ ]scope/i,
  ],
  [
    "not_connected",
    /no (?:active )?connect(?:ion|ed account)|not connected|connected ?account[\w ]*not ?found|reconnect|auth(?:entication|orization)? required|\b401\b|unauthori[sz]ed|invalid[_ ]grant|(?:token|connection|credentials?)[\w ]{0,20}(?:expired|revoked|inactive)/i,
  ],
  ["timeout", /timed? ?out|timeout|etimedout|\b504\b|deadline exceeded/i],
  [
    "rejected",
    /\b(?:400|404|409|422)\b|bad request|invalid|validation|not found|already exists|conflict|not available|cannot be used|must be|re-issue|split it|required/i,
  ],
];

const UnknownRecord = Schema.Record({ key: Schema.String, value: Schema.Unknown });

const TargetUrl = Schema.String.pipe(Schema.pattern(/^https?:\/\/\S+$/i), Schema.maxLength(2048));

const TargetRef = Schema.Union(
  Schema.NonEmptyTrimmedString.pipe(Schema.maxLength(256)),
  Schema.Int,
);

const StatusField = Schema.optional(Schema.Union(Schema.Number, Schema.String));

const ErrorFields = Schema.Struct({
  _tag: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  message: Schema.optional(Schema.String),
  error: Schema.optional(Schema.Unknown),
  status: StatusField,
  statusCode: StatusField,
  status_code: StatusField,
});

const MultiExecuteResult = Schema.Struct({
  successful: Schema.optional(Schema.Boolean),
  error: Schema.optional(Schema.Unknown),
  data: Schema.optional(
    Schema.NullOr(Schema.Struct({ results: Schema.optional(Schema.Array(Schema.Unknown)) })),
  ),
});

const MultiExecuteItemResult = Schema.Struct({
  index: Schema.Number,
  error: Schema.optional(Schema.Unknown),
  response: Schema.optional(Schema.Unknown),
});

const MultiExecuteItemResponse = Schema.Struct({
  successful: Schema.optional(Schema.Boolean),
  error: Schema.optional(Schema.Unknown),
});

const MemoryToolResult = Schema.Struct({
  remembered: Schema.optional(Schema.Boolean),
  forgotten: Schema.optional(Schema.Boolean),
  memoryId: Schema.optional(Schema.String),
});

export const actionEffect = (toolSlug: string) =>
  READ_SLUG_PATTERN.test(toolSlug.toUpperCase()) ? ("read" as const) : ("write" as const);

export const toolkitOfSlug = (toolSlug: string) =>
  pipe(
    Option.fromNullable(MCP_SLUG_PATTERN.exec(toolSlug)),
    Option.flatMapNullable(([, connector]) => connector),
    Option.orElse(() => Array.head(toolSlug.split("_"))),
    Option.getOrElse(() => toolSlug),
  ).toLowerCase();

const firstField = <A, I>(
  levels: ReadonlyArray<Readonly<Record<string, unknown>>>,
  keys: ReadonlyArray<string>,
  schema: Schema.Schema<A, I>,
) =>
  Array.findFirst(levels, (level) =>
    Array.findFirst(keys, (key) => Schema.decodeUnknownOption(schema)(level[key])),
  );

export const actionTarget = (result: unknown): ActionTarget => {
  const top = Schema.decodeUnknownOption(UnknownRecord)(result);
  const data = Option.flatMap(top, (record) =>
    Schema.decodeUnknownOption(UnknownRecord)(record.data),
  );
  const levels = Array.getSomes([top, data]);

  return {
    targetUrl: firstField(levels, URL_KEYS, TargetUrl),
    targetRef: Option.map(firstField(levels, REF_KEYS, TargetRef), String),
  };
};

const fieldsText = (value: unknown): string =>
  pipe(
    Schema.decodeUnknownOption(ErrorFields)(value),
    Option.map((fields) =>
      [
        fields._tag,
        fields.name,
        fields.message,
        ...Array.map(
          Array.getSomes([
            Option.fromNullable(fields.status),
            Option.fromNullable(fields.statusCode),
            Option.fromNullable(fields.status_code),
          ]),
          (status) => `status ${status}`,
        ),
        Predicate.isNotNullable(fields.error) ? errorText(fields.error) : undefined,
      ]
        .filter(Predicate.isNotNullable)
        .join(" "),
    ),
    Option.getOrElse(() => ""),
  );

const errorText = (value: unknown): string =>
  Match.value(value).pipe(
    Match.when(Predicate.isString, (text: string) => text),
    Match.when(Predicate.isNumber, (status) => `status ${status}`),
    Match.when(Match.instanceOf(Error), (error) =>
      `${error.name} ${error.message} ${fieldsText(error)}`.trim(),
    ),
    Match.orElse(fieldsText),
  );

export const failureCategoryOf = (error: unknown) => {
  if (Cause.isTimeoutException(error)) return "timeout";

  const text = errorText(error);

  return pipe(
    CATEGORY_PATTERNS,
    Array.findFirst(([, pattern]) => pattern.test(text)),
    Option.map(([category]) => category),
    Option.getOrElse((): CircleAgentFailureCategory => "unknown"),
  );
};

export const failedOutcome = (category: CircleAgentFailureCategory) =>
  ({
    status: "failed",
    targetUrl: Option.none(),
    targetRef: Option.none(),
    failureCategory: Option.some(category),
  }) satisfies FinishedActionOutcome;

const isPresent = (value: unknown) => Predicate.isNotNullable(value) && value !== "";

const multiExecuteItemOutcome = (
  entry: typeof MultiExecuteItemResult.Type,
): FinishedActionOutcome => {
  const response = Schema.decodeUnknownOption(MultiExecuteItemResponse)(entry.response);
  const responseError = Option.flatMapNullable(response, ({ error }) => error);
  const failed =
    isPresent(entry.error) ||
    Option.exists(responseError, isPresent) ||
    Option.exists(response, ({ successful }) => successful === false);

  if (!failed) {
    return { status: "succeeded", ...actionTarget(entry.response), failureCategory: Option.none() };
  }

  return failedOutcome(
    failureCategoryOf(
      isPresent(entry.error) ? entry.error : Option.getOrElse(responseError, () => entry.response),
    ),
  );
};

export const multiExecuteOutcomes = <A>(result: unknown, items: ReadonlyArray<A>) => {
  const decoded = Schema.decodeUnknownOption(MultiExecuteResult)(result);
  const entries = pipe(
    decoded,
    Option.flatMapNullable(({ data }) => data?.results),
    Option.getOrElse((): ReadonlyArray<unknown> => []),
    Array.filterMap((entry) => Schema.decodeUnknownOption(MultiExecuteItemResult)(entry)),
  );
  const callFailure = pipe(
    decoded,
    Option.filter(({ successful }) => successful === false),
    Option.map(({ error }) => failedOutcome(failureCategoryOf(error))),
  );

  return Array.map(items, (item, index) => ({
    item,
    outcome: pipe(
      Array.findFirst(entries, (entry) => entry.index === index),
      Option.map(multiExecuteItemOutcome),
      Option.orElse(() => callFailure),
    ),
  }));
};

export const memoryResultOutcome = (result: unknown): FinishedActionOutcome =>
  pipe(
    Schema.decodeUnknownOption(MemoryToolResult)(result),
    Option.filter(({ remembered, forgotten }) => remembered === true || forgotten === true),
    Option.match({
      onNone: () => failedOutcome("rejected"),
      onSome: ({ memoryId }) => ({
        status: "succeeded",
        targetUrl: Option.none(),
        targetRef: Option.fromNullable(memoryId),
        failureCategory: Option.none(),
      }),
    }),
  );

export const memoryFailureCategory = (error: unknown) =>
  INTERNAL_TOOL_FAILURE_PATTERN.test(errorText(error))
    ? ("unknown" as const)
    : ("rejected" as const);

const ForgetMemoryId = Schema.Struct({
  memoryId: Schema.NonEmptyTrimmedString.pipe(Schema.maxLength(256)),
});

export const forgottenMemoryId = (kind: LedgerMemoryKind, params: unknown) =>
  kind === "forget"
    ? Option.map(Schema.decodeUnknownOption(ForgetMemoryId)(params), ({ memoryId }) => memoryId)
    : Option.none();

const unresolvedOutcome = (item: ClassifiedConnectionItem, outcome: FinishedActionOutcome) =>
  item.effect === "write" ? Option.none() : Option.some(outcome);

export const connectionOutcomes = (
  started: ReadonlyArray<StartedConnectionItem>,
  outcome: ToolCallOutcome,
) =>
  Either.match(outcome, {
    onRight: (result) =>
      Array.map(multiExecuteOutcomes(result, started), ({ item, outcome: finished }) => ({
        item,
        outcome: Option.orElse(finished, () => unresolvedOutcome(item, failedOutcome("unknown"))),
      })),
    onLeft: (error) =>
      Array.map(started, (item) => ({
        item,
        outcome: Match.value(error).pipe(
          Match.tagsExhaustive({
            TimeoutException: () => unresolvedOutcome(item, failedOutcome("timeout")),
            LedgerToolCallError: ({ cause }) =>
              Option.some(failedOutcome(failureCategoryOf(cause))),
          }),
        ),
      })),
  });
