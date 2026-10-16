import type {
  ConnectorExecuteEnvelope,
  ConnectorExecuteInputRequest,
  ConnectorExecuteItem,
} from "@reintersect/database/agentTranscript";
import type { McpToolOutput } from "@reintersect/effect/services";
import type { ToolApprovalOutput } from "#ai/approvals/index";
import type { ConnectedToolExecuteServices } from "./toolsExecute";
import type { ConnectedToolsTurn } from "./toolsTypes";
import { isMcpSlug } from "@reintersect/effect/services";
import { tool } from "ai";
import { Array, Match, Option, pipe, Record, type Runtime, Schema, Stream } from "effect";
import { TOOL_APPROVAL_REFUSAL_MESSAGES } from "#ai/approvals/index";
import { executeConnectedTools } from "./toolsExecute";
import { legacyMcpInputSchema } from "./toolsSchemas";

type LegacyMcpToolOutput = McpToolOutput | ConnectorExecuteInputRequest | ToolApprovalOutput;

const McpItemData = Schema.Struct({
  text: Schema.String,
  structuredContent: Schema.optional(Schema.Unknown),
  textTruncated: Schema.optional(Schema.Boolean),
});

const connectorIdOf = (item: ConnectorExecuteItem) =>
  item.connector?.id ?? item.connection?.connectorId ?? "";

const fallbackText = (item: ConnectorExecuteItem) =>
  pipe(
    Option.fromNullable(item.error),
    Option.orElse(() => Option.fromNullable(item.response?.error)),
    Option.getOrElse(() => JSON.stringify(item.response?.data ?? null)),
  );

const completedOutput = (item: ConnectorExecuteItem): McpToolOutput => {
  const isError = item.status !== "succeeded";
  const truncated = item.truncated !== undefined;

  return Option.match(Schema.decodeUnknownOption(McpItemData)(item.response?.data), {
    onNone: () => ({ status: "completed", isError, text: fallbackText(item), truncated }),
    onSome: ({ text, structuredContent, textTruncated }) => ({
      status: "completed",
      isError,
      text,
      truncated: truncated || textTruncated === true,
      ...(structuredContent === undefined ? {} : { structuredContent }),
    }),
  });
};

const connectionOutput = (item: ConnectorExecuteItem): McpToolOutput =>
  Option.match(Option.fromNullable(item.connection?.requiredScope), {
    onNone: () => ({
      status: "connection-required",
      connectorId: connectorIdOf(item),
      reason: "NotConnected",
    }),
    onSome: (requiredScope) => ({
      status: "scope-required",
      connectorId: connectorIdOf(item),
      requiredScope,
    }),
  });

const refusedOutput = (item: ConnectorExecuteItem): ToolApprovalOutput => {
  const refusal = item.status === "denied" ? "denied" : "expired";

  return {
    status: refusal,
    approvalId: item.approval?.approvalId ?? "",
    message: item.error ?? TOOL_APPROVAL_REFUSAL_MESSAGES[refusal],
  };
};

const approvalOutput = (item: ConnectorExecuteItem) =>
  Option.map(
    Option.fromNullable(item.approval),
    ({ approvalId, expiresAt, summary }): ToolApprovalOutput => ({
      ...summary,
      status: "approval-requested",
      approvalId,
      expiresAt: Date.parse(expiresAt),
    }),
  );

const legacyMcpOutputOf = (item: ConnectorExecuteItem): Option.Option<LegacyMcpToolOutput> =>
  Match.value(item.status).pipe(
    Match.when("approval-requested", () => approvalOutput(item)),
    Match.when("input-requested", () => Option.fromNullable(item.input)),
    Match.whenOr("denied", "expired", () => Option.some(refusedOutput(item))),
    Match.when("connection-required", () => Option.some(connectionOutput(item))),
    Match.when("timed-out", () =>
      Option.some<McpToolOutput>({
        status: "failed",
        connectorId: connectorIdOf(item),
        reason: "timeout",
      }),
    ),
    Match.whenOr("succeeded", "failed", () => Option.some(completedOutput(item))),
    Match.whenOr("queued", "running", () => Option.none()),
    Match.exhaustive,
  );

const legacyMcpEnvelopeOutput = ({ error, data }: ConnectorExecuteEnvelope) =>
  Option.match(Array.head(data.results), {
    onNone: () =>
      Option.some<LegacyMcpToolOutput>({
        status: "completed",
        isError: true,
        text: error ?? "This tool did not run.",
        truncated: false,
      }),
    onSome: legacyMcpOutputOf,
  });

export interface LegacyMcpToolsOptions {
  readonly turn: ConnectedToolsTurn;
  readonly runtime: Runtime.Runtime<ConnectedToolExecuteServices>;
  readonly names: ReadonlyArray<string>;
}

const legacyMcpTool = ({ turn, runtime }: Omit<LegacyMcpToolsOptions, "names">, slug: string) =>
  tool({
    inputSchema: legacyMcpInputSchema,
    execute: (input, { toolCallId, abortSignal }) =>
      executeConnectedTools({
        turn,
        input: { tools: [{ tool_slug: slug, arguments: input }] },
        toolCallId,
        abortSignal,
      }).pipe(Stream.filterMap(legacyMcpEnvelopeOutput), Stream.toAsyncIterableRuntime(runtime)),
  });

export const legacyMcpTools = ({ names, ...options }: LegacyMcpToolsOptions) =>
  Record.fromEntries(
    Array.map(
      Array.filter(names, isMcpSlug),
      (slug) => [slug, legacyMcpTool(options, slug)] as const,
    ),
  );
