import type { ConnectorItemView, ExecutePartSource } from "./types";
import { ToolApprovalSummary } from "@reintersect/background-jobs/ai/approvals";
import {
  ConnectorExecuteApproval,
  ConnectorExecuteConnection,
  ConnectorExecuteConnector,
  ConnectorExecuteInputRequest,
  ConnectorExecuteItemStatus,
  ConnectorExecuteTruncation,
  ConnectorToolSource,
} from "@reintersect/database/agentTranscript";
import { Array, DateTime, Match, Option, Predicate, pipe, Schema, String } from "effect";
import { toolDisplayName } from "$lib/components/agents/integrations/integrationToolParts";
import { lowerFirst } from "./sentence";

interface ResultRecord {
  readonly [key: string]: unknown;
}

interface ItemSlot {
  readonly index: number;
  readonly toolSlug: string;
}

interface ItemOptions extends ItemSlot {
  readonly part: ExecutePartSource;
  readonly result: ResultRecord;
  readonly enveloped: boolean;
}

interface ToolTitleOptions {
  readonly toolSlug: string;
  readonly toolkit: string | undefined;
  readonly toolName: string | undefined;
}

const MCP_TOOL_SLUG = /^mcp_(.+?)__(.+)$/u;

const TOOLKIT_SLUG_PREFIX = /^[A-Z0-9]+_/u;

const NO_RESULT: ResultRecord = {};

const ItemApproval = Schema.Struct({
  ...ConnectorExecuteApproval.fields,
  summary: ToolApprovalSummary,
});

const ItemInput = ConnectorExecuteInputRequest.pipe(Schema.omit("status"));

const ExecuteInput = Schema.Struct({ tools: Schema.Array(Schema.Unknown) });

const ExecuteTool = Schema.Struct({ tool_slug: Schema.String });

const ExecuteOutput = Schema.Struct({
  data: Schema.Struct({ results: Schema.Array(Schema.Unknown) }),
});

const decoded = <A, I>(schema: Schema.Schema<A, I>, value: unknown) =>
  Schema.decodeUnknownOption(schema)(value);

export const isMcpToolSlug = (toolSlug: string) => MCP_TOOL_SLUG.test(toolSlug);

const resultsOf = (output: unknown) =>
  pipe(
    decoded(ExecuteOutput, output),
    Option.map(({ data }) =>
      Array.filter(
        data.results,
        (result): result is ResultRecord =>
          Predicate.isRecord(result) && Predicate.isNumber(result.index),
      ),
    ),
    Option.getOrElse((): ReadonlyArray<ResultRecord> => []),
  );

const slotsOf = (input: unknown, results: ReadonlyArray<ResultRecord>) => {
  const tools = Option.match(decoded(ExecuteInput, input), {
    onNone: () => [],
    onSome: ({ tools: called }) =>
      Array.filterMap(called, (tool, index) =>
        Option.map(decoded(ExecuteTool, tool), ({ tool_slug }) => ({ index, toolSlug: tool_slug })),
      ),
  });

  if (tools.length > 0) return tools;

  return Array.map(
    results,
    (result): ItemSlot => ({
      index: Number(result.index),
      toolSlug: Predicate.isString(result.tool_slug) ? result.tool_slug : "",
    }),
  );
};

const errorTextOf = (value: unknown) =>
  Match.value(value).pipe(
    Match.when(Predicate.isString, (text) => Option.liftPredicate(text, String.isNonEmpty)),
    Match.when(Predicate.isRecord, (record) => Option.some(JSON.stringify(record))),
    Match.orElse(() => Option.none<string>()),
  );

const errorOf = (result: ResultRecord) =>
  Option.orElse(errorTextOf(result.error), () =>
    Predicate.isRecord(result.response) ? errorTextOf(result.response.error) : Option.none(),
  );

const failedResult = (result: ResultRecord) =>
  Option.isSome(errorOf(result)) ||
  result.successful === false ||
  (Predicate.isRecord(result.response) && result.response.successful === false);

const derivedStatus = (state: string, result: ResultRecord): ConnectorExecuteItemStatus =>
  Match.value(state).pipe(
    Match.when("output-error", (): ConnectorExecuteItemStatus => "failed"),
    Match.when("output-denied", (): ConnectorExecuteItemStatus => "denied"),
    Match.when(
      "output-available",
      (): ConnectorExecuteItemStatus => (failedResult(result) ? "failed" : "succeeded"),
    ),
    Match.orElse((): ConnectorExecuteItemStatus => "running"),
  );

const statusOf = ({ part, result, enveloped }: ItemOptions) =>
  Option.getOrElse(decoded(ConnectorExecuteItemStatus, result.status), () =>
    enveloped && part.state === "output-available" && part.preliminary === true
      ? "queued"
      : derivedStatus(part.state, result),
  );

const itemOf = (options: ItemOptions): ConnectorItemView => {
  const { index, toolSlug, result } = options;
  const mcp = MCP_TOOL_SLUG.exec(toolSlug);

  return {
    index,
    toolSlug,
    source: Option.getOrElse(decoded(ConnectorToolSource, result.source), () =>
      mcp === null ? "composio" : "mcp",
    ),
    toolkit: Option.getOrElse(decoded(Schema.String, result.toolkit), () => mcp?.[1]),
    toolkitName: Option.getOrUndefined(decoded(Schema.NonEmptyString, result.toolkitName)),
    connector: Option.getOrUndefined(decoded(ConnectorExecuteConnector, result.connector)),
    status: statusOf(options),
    error: Option.getOrUndefined(errorOf(result)),
    approval: Option.getOrUndefined(
      Option.map(decoded(ItemApproval, result.approval), ({ approvalId, summary, expiresAt }) => ({
        approvalId,
        summary,
        expiresAt: Option.getOrUndefined(
          Option.map(DateTime.make(expiresAt), DateTime.toEpochMillis),
        ),
      })),
    ),
    input: Option.getOrUndefined(
      Option.map(decoded(ItemInput, result.input), (input) => ({
        ...input,
        status: "input-requested" as const,
      })),
    ),
    connection: Option.getOrUndefined(decoded(ConnectorExecuteConnection, result.connection)),
    truncated: Option.getOrUndefined(decoded(ConnectorExecuteTruncation, result.truncated)),
  };
};

export const connectorItemsOf = (part: ExecutePartSource): ReadonlyArray<ConnectorItemView> => {
  if (part.state === "input-streaming") return [];

  const results = resultsOf(part.output);
  const enveloped = Array.some(results, (result) =>
    Option.isSome(decoded(ConnectorExecuteItemStatus, result.status)),
  );

  return Array.map(slotsOf(part.input, results), (slot) =>
    itemOf({
      ...slot,
      part,
      enveloped,
      result: Option.getOrElse(
        Array.findFirst(results, (result) => result.index === slot.index),
        () => NO_RESULT,
      ),
    }),
  );
};

const WAITING_STATUSES: ReadonlySet<ConnectorExecuteItemStatus> = new Set([
  "approval-requested",
  "input-requested",
]);

const ONGOING_STATUSES: ReadonlySet<ConnectorExecuteItemStatus> = new Set(["queued", "running"]);

export const isWaitingItem = ({ status }: ConnectorItemView) => WAITING_STATUSES.has(status);

export const isOngoingItem = ({ status }: ConnectorItemView) => ONGOING_STATUSES.has(status);

export const needsMember = (item: ConnectorItemView) =>
  isWaitingItem(item) || item.status === "connection-required";

export const lacksRequestPayload = (item: ConnectorItemView) =>
  (item.status === "approval-requested" && item.approval === undefined) ||
  (item.status === "input-requested" && item.input === undefined);

export const connectorToolTitle = ({ toolSlug, toolkit, toolName }: ToolTitleOptions) => {
  if (toolName !== undefined && String.isNonEmpty(toolName)) return lowerFirst(toolName);

  const mcp = MCP_TOOL_SLUG.exec(toolSlug);

  if (mcp !== null) return toolDisplayName(mcp[2] ?? "");

  const prefix = toolkit === undefined ? "" : `${toolkit.toUpperCase()}_`;
  const bare =
    prefix !== "" && toolSlug.startsWith(prefix)
      ? toolSlug.slice(prefix.length)
      : toolSlug.replace(TOOLKIT_SLUG_PREFIX, "");

  return toolDisplayName(bare.toLowerCase());
};
