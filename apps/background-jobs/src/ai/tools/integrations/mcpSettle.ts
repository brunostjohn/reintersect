import type { McpAgentTool, McpToolAgentKind, McpToolOutput } from "@reintersect/effect/services";
import type { IntegrationToolMode, IntegrationTurnUser } from "./types";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, Option, String } from "effect";
import { McpSnapshotScheduling } from "./mcpSnapshotScheduling";

const SNAPSHOT_REFRESH_WINDOW = Duration.minutes(10);

const SNAPSHOT_REFRESH_REASONS: ReadonlyArray<string> = ["stale", "tool-not-found"];

interface SnapshotRefreshOptions {
  readonly connectorId: string;
  readonly memberId: string;
}

export const refreshMcpSnapshot = Effect.fn("ai.integrations.refreshMcpSnapshot")(
  function* ({ connectorId, memberId }: SnapshotRefreshOptions) {
    const jobs = yield* Effect.serviceOption(McpSnapshotScheduling);
    const now = yield* Clock.currentTimeMillis;

    const window = Math.floor(now / Duration.toMillis(SNAPSHOT_REFRESH_WINDOW));

    yield* Option.match(jobs, {
      onNone: () =>
        Effect.logWarning("Skipped an MCP tool snapshot refresh without a job scheduler", {
          connectorId,
        }),
      onSome: ({ refresh }) =>
        refresh({ connectorId, memberId, idempotencyKey: `${connectorId}-${window}` }),
    });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Could not schedule an MCP tool snapshot refresh", { cause }),
  ),
);

const scopeArgument = (requiredScope: string) =>
  String.isNonEmpty(requiredScope) ? `, scope ${JSON.stringify(requiredScope)}` : "";

export const mcpConnectionRequiredText = (connectorId: string) =>
  `The member has not connected this integration, so the tool did not run. Call createConnection with connectorId "${connectorId}" and a purpose to ask them to connect it, then retry this tool once it reports connected.`;

export const mcpScopeRequiredText = (connectorId: string, requiredScope: string) =>
  `The member's connection needs more access before this tool can run. Call createConnection with connectorId "${connectorId}"${scopeArgument(requiredScope)} and a purpose to ask them to grant it, then retry this tool once it reports connected.`;

export interface SettleMcpToolCallOptions {
  readonly user: IntegrationTurnUser;
  readonly agentTool: Pick<McpAgentTool, "connectorId" | "annotations">;
  readonly mode: IntegrationToolMode;
  readonly agentKind: McpToolAgentKind;
  readonly conversationId: Option.Option<string>;
  readonly toolCallId: string;
  readonly itemIndex: Option.Option<number>;
  readonly output: McpToolOutput;
}

const captureMcpToolCall = Effect.fn("ai.integrations.captureMcpToolCall")(
  function* ({
    user,
    agentTool,
    mode,
    agentKind,
    conversationId,
    toolCallId,
    itemIndex,
    output,
  }: SettleMcpToolCallOptions) {
    const analytics = yield* AnalyticsService;

    const callKey = Option.match(itemIndex, {
      onNone: () => toolCallId,
      onSome: (index) => `${toolCallId}-${index}`,
    });

    yield* analytics.forSubject(user).capture("mcp_tool_call_completed", {
      connector_id: agentTool.connectorId,
      ...Option.match(conversationId, {
        onNone: () => ({}),
        onSome: (conversation_id) => ({ conversation_id }),
      }),
      tool_call_id: toolCallId,
      agent_kind: agentKind,
      status: output.status,
      ...(output.status === "failed" ? { failure_reason: output.reason } : {}),
      is_error: output.status === "completed" ? output.isError : true,
      read_only: agentTool.annotations.readOnly,
      attended: mode === "attended",
      $insert_id: Option.match(conversationId, {
        onNone: () => `mcp-tool-call-${callKey}`,
        onSome: (id) => `mcp-tool-call-${id}-${callKey}`,
      }),
    });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Could not record an MCP tool call", { cause }),
  ),
);

export const settleMcpToolCall = (options: SettleMcpToolCallOptions) =>
  Effect.when(
    refreshMcpSnapshot({
      connectorId: options.agentTool.connectorId,
      memberId: options.user.memberId,
    }),
    () =>
      options.output.status === "failed" &&
      Array.contains(SNAPSHOT_REFRESH_REASONS, options.output.reason),
  ).pipe(Effect.zipRight(captureMcpToolCall(options)));
