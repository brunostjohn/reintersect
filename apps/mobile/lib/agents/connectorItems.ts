import type { ConnectorItem, ConnectorPartLike } from "./types";
import { WebSearchArgumentsSchema } from "@reintersect/background-jobs/ai";
import {
  ConnectorExecuteApproval,
  ConnectorExecuteConnection,
  ConnectorExecuteConnector,
  ConnectorExecuteInputRequest,
  ConnectorExecuteItemStatus,
  ConnectorExecuteOutput,
  ConnectorExecuteTruncation,
  ConnectorToolSource,
  readableMcpData,
} from "@reintersect/database/agentTranscript";
import { Array, DateTime, Option, Order, Predicate, pipe, Record, Schema, String } from "effect";

const FAILURE_STATUSES: ReadonlyArray<ConnectorExecuteItemStatus> = [
  "failed",
  "denied",
  "expired",
  "timed-out",
];

const MCP_TOOL_KEY = /^mcp_(.+?)__(.+)$/u;

const ToolEntry = Schema.Struct({
  tool_slug: Schema.optional(Schema.NullOr(Schema.String)),
  arguments: Schema.optional(Schema.Unknown),
});

const ToolList = Schema.Struct({ tools: Schema.Array(Schema.Unknown) });

const ConnectorPart = Schema.Struct({
  state: Schema.String,
  preliminary: Schema.optional(Schema.Boolean),
  errorText: Schema.optional(Schema.String),
  input: Schema.optional(Schema.Unknown),
  output: Schema.optional(Schema.Unknown),
});

const ResultEntry = Schema.Struct({
  index: Schema.Number,
  tool_slug: Schema.optional(Schema.NullOr(Schema.String)),
  source: Schema.optional(Schema.Unknown),
  toolkit: Schema.optional(Schema.Unknown),
  toolkitName: Schema.optional(Schema.Unknown),
  connector: Schema.optional(Schema.Unknown),
  status: Schema.optional(Schema.Unknown),
  response: Schema.optional(Schema.Unknown),
  error: Schema.optional(Schema.Unknown),
  successful: Schema.optional(Schema.Unknown),
  itemCount: Schema.optional(Schema.Number),
  preview: Schema.optional(Schema.String),
  approval: Schema.optional(Schema.Unknown),
  input: Schema.optional(Schema.Unknown),
  connection: Schema.optional(Schema.Unknown),
  truncated: Schema.optional(Schema.Unknown),
});

const Envelope = Schema.Struct({
  successful: Schema.optional(Schema.Unknown),
  error: Schema.optional(Schema.Unknown),
  data: Schema.optional(
    Schema.NullOr(Schema.Struct({ results: Schema.optional(Schema.Array(Schema.Unknown)) })),
  ),
});

const FullOutputs = ConnectorExecuteOutput.pipe(Schema.pick("fullOutputs"));

const ItemResponse = Schema.Struct({
  successful: Schema.optional(Schema.Unknown),
  data: Schema.optional(Schema.Unknown),
  error: Schema.optional(Schema.Unknown),
});

const McpResponse = Schema.Struct({ data: Schema.Unknown });

const isMcpResponse = Schema.is(McpResponse);

const isUnknownArray = Schema.is(Schema.Array(Schema.Unknown));

type Result = typeof ResultEntry.Type;

type DecodedEnvelope = typeof Envelope.Type;

interface ToolCall {
  readonly slug: string | undefined;
  readonly query: string | undefined;
}

const decodedField = <A, I>(schema: Schema.Schema<A, I>, value: unknown) =>
  Option.getOrUndefined(Schema.decodeUnknownOption(schema)(value));

const isFailedConnectorStatus = (status: ConnectorExecuteItemStatus) =>
  Array.contains(FAILURE_STATUSES, status);

export const isWaitingConnectorStatus = (status: ConnectorExecuteItemStatus) =>
  status === "approval-requested" || status === "input-requested";

const textOf = (value: unknown) =>
  pipe(
    Option.fromNullable(value),
    Option.map((present) => (Predicate.isString(present) ? present : JSON.stringify(present))),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
  );

const toolCallsOf = (input: unknown) =>
  Option.match(Schema.decodeUnknownOption(ToolList)(input), {
    onNone: (): ReadonlyArray<ToolCall> => [],
    onSome: ({ tools }) =>
      Array.map(tools, (tool) => {
        const entry = decodedField(ToolEntry, tool);

        return {
          slug: entry?.tool_slug ?? undefined,
          query: decodedField(WebSearchArgumentsSchema, entry?.arguments)?.query,
        };
      }),
  });

const resultsOf = (envelope: Option.Option<DecodedEnvelope>) =>
  Array.filterMap(
    Option.getOrElse(
      Option.flatMapNullable(envelope, ({ data }) => data?.results),
      (): ReadonlyArray<unknown> => [],
    ),
    (result) => Schema.decodeUnknownOption(ResultEntry)(result),
  );

const responseOf = (result: Result) => Schema.decodeUnknownOption(ItemResponse)(result.response);

const errorOf = (result: Result) =>
  Option.orElse(textOf(result.error), () =>
    Option.flatMap(responseOf(result), ({ error }) => textOf(error)),
  );

const resultFailed = (result: Result) =>
  Option.isSome(errorOf(result)) ||
  result.successful === false ||
  Option.exists(responseOf(result), ({ successful }) => successful === false);

const missingResultStatus = (part: ConnectorPartLike, envelopeFailed: boolean) => {
  if (part.preliminary === true) return "queued";

  return envelopeFailed ? "failed" : "succeeded";
};

interface StatusOptions {
  readonly part: ConnectorPartLike;
  readonly result: Option.Option<Result>;
  readonly envelopeFailed: boolean;
}

const statusOf = ({ part, result, envelopeFailed }: StatusOptions): ConnectorExecuteItemStatus => {
  const found = Option.getOrUndefined(result);
  const reported = decodedField(ConnectorExecuteItemStatus, found?.status);

  if (part.state === "output-denied") return "denied";
  if (part.state === "output-error")
    return reported !== undefined && isFailedConnectorStatus(reported) ? reported : "failed";
  if (part.state !== "output-available") return "running";
  if (reported !== undefined) return reported;
  if (found === undefined) return missingResultStatus(part, envelopeFailed);

  return resultFailed(found) ? "failed" : "succeeded";
};

const sourceOf = (result: Result | undefined, toolSlug: string | undefined) => {
  const reported = decodedField(ConnectorToolSource, result?.source);

  if (reported !== undefined) return reported;
  if (result?.connector !== undefined || (toolSlug !== undefined && MCP_TOOL_KEY.test(toolSlug)))
    return "mcp";

  return toolSlug === undefined ? undefined : "composio";
};

const mcpToolNameOf = (toolSlug: string | undefined) =>
  pipe(
    Option.fromNullable(toolSlug),
    Option.flatMapNullable((slug) => MCP_TOOL_KEY.exec(slug)?.[2]),
    Option.map((name) => name.replace(/[_-]+/gu, " ").trim()),
    Option.getOrUndefined,
  );

const itemCountOf = (data: unknown) =>
  pipe(
    Option.liftPredicate(data, isUnknownArray),
    Option.orElse(() =>
      pipe(
        Option.liftPredicate(data, Predicate.isRecord),
        Option.map((record) => Array.filter(Object.values(record), isUnknownArray)),
        Option.filter((lists) => lists.length === 1),
        Option.flatMap(Array.head),
      ),
    ),
    Option.map((list) => list.length),
  );

const readableResponse = (response: unknown) =>
  isMcpResponse(response) ? { ...response, data: readableMcpData(response.data) } : response;

interface ItemOptions {
  readonly index: number;
  readonly call: ToolCall | undefined;
  readonly result: Option.Option<Result>;
  readonly part: ConnectorPartLike;
  readonly envelope: Option.Option<DecodedEnvelope>;
}

const itemOf = ({ index, call, result, part, envelope }: ItemOptions): ConnectorItem => {
  const found = Option.getOrUndefined(result);
  const toolSlug = call?.slug ?? found?.tool_slug ?? undefined;
  const status = statusOf({
    part,
    result,
    envelopeFailed: Option.exists(envelope, ({ successful }) => successful === false),
  });
  const approval = Option.getOrUndefined(
    Option.flatMap(
      Schema.decodeUnknownOption(ConnectorExecuteApproval)(found?.approval),
      ({ expiresAt, ...requested }) =>
        Option.map(DateTime.make(expiresAt), (at) => ({
          ...requested,
          expiresAt: DateTime.toEpochMillis(at),
        })),
    ),
  );
  const input = decodedField(ConnectorExecuteInputRequest, found?.input);
  const source = sourceOf(found, toolSlug);
  const data = Option.flatMapNullable(
    Option.flatMap(result, responseOf),
    ({ data: value }) => value,
  );
  const error = pipe(
    Option.flatMap(result, errorOf),
    Option.orElse(() => textOf(part.errorText)),
    Option.orElse(() => Option.flatMap(envelope, ({ error: failure }) => textOf(failure))),
  );

  return {
    index,
    status,
    source,
    toolSlug,
    toolkit: decodedField(Schema.String, found?.toolkit) ?? MCP_TOOL_KEY.exec(toolSlug ?? "")?.[1],
    toolkitName: decodedField(Schema.NonEmptyTrimmedString, found?.toolkitName),
    toolName:
      source === "mcp"
        ? (approval?.summary.toolTitle ?? input?.toolTitle ?? mcpToolNameOf(toolSlug))
        : undefined,
    query: call?.query,
    connector: decodedField(ConnectorExecuteConnector, found?.connector),
    error: isFailedConnectorStatus(status) ? Option.getOrUndefined(error) : undefined,
    itemCount: found?.itemCount ?? Option.getOrUndefined(Option.flatMap(data, itemCountOf)),
    preview: found?.preview,
    result: source === "mcp" ? readableResponse(found?.response) : found?.response,
    approval,
    input,
    connection: decodedField(ConnectorExecuteConnection, found?.connection),
    truncated: decodedField(ConnectorExecuteTruncation, found?.truncated),
  };
};

const partItemsOf = (part: ConnectorPartLike) => {
  if (part.state === "input-streaming") return [];

  const calls = toolCallsOf(part.input);
  const envelope = Schema.decodeUnknownOption(Envelope)(part.output);
  const results = resultsOf(envelope);
  const indexes = pipe(
    Array.appendAll(
      Array.map(calls, (_, index) => index),
      Array.map(results, ({ index }) => index),
    ),
    Array.dedupe,
    Array.sort(Order.number),
  );

  return Array.map(indexes, (index) =>
    itemOf({
      index,
      call: calls[index],
      result: Array.findFirst(results, (result) => result.index === index),
      part,
      envelope,
    }),
  );
};

export const connectorItemsOf = (part: unknown) =>
  Option.match(Schema.decodeUnknownOption(ConnectorPart)(part), {
    onNone: (): ReadonlyArray<ConnectorItem> => [],
    onSome: partItemsOf,
  });

export const truncatedFullOutput = (output: unknown, fullOutputId: string) =>
  pipe(
    Schema.decodeUnknownOption(FullOutputs)(output),
    Option.flatMapNullable(({ fullOutputs }) => fullOutputs),
    Option.flatMap((fullOutputs) => Record.get(fullOutputs, fullOutputId)),
  );
