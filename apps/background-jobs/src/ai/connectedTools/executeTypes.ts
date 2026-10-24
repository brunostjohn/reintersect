import type { ConnectorExecuteItem } from "@reintersect/database/agentTranscript";
import type {
  ComposioConnectionsRead,
  ConnectedToolsSearchActor,
  McpAgentTool,
  McpToolAgentKind,
  McpToolRef,
  PersonalAllowlist,
} from "@reintersect/effect/services";
import type { Effect, Option } from "effect";
import type { ToolApprovalTurn } from "#ai/approvals/index";
import type { McpInputTurn } from "#ai/tools/integrations/mcpInput";
import type { IntegrationToolMode, IntegrationTurnUser } from "#ai/tools/integrations/types";
import type { McpConnectorLoadError } from "./executeErrors";

export interface ExecuteItemInput {
  readonly tool_slug: string;
  readonly arguments: Readonly<Record<string, unknown>>;
  readonly auth?: unknown;
}

export interface ExecuteConnectorToolsOptions {
  readonly actor: IntegrationTurnUser;
  readonly mode: IntegrationToolMode;
  readonly agentKind: McpToolAgentKind;
  readonly conversationId?: string;
  readonly toolCallId: string;
  readonly abortSignal?: AbortSignal;
  readonly items: ReadonlyArray<ExecuteItemInput>;
  readonly codingToolsActive: boolean;
  readonly personalConnections?: boolean;
  readonly personalAllowlist?: PersonalAllowlist;
  readonly readOnly?: boolean;
  readonly mcpConnectors?: boolean;
}

export interface ExecuteItemSnapshot {
  readonly item: ConnectorExecuteItem;
  readonly fullOutput: Option.Option<unknown>;
}

export interface LoadedMcpConnector {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly tools: ReadonlyArray<McpAgentTool>;
}

export interface ExecuteRun {
  readonly options: ExecuteConnectorToolsOptions;
  readonly catalogActor: ConnectedToolsSearchActor;
  readonly approvalTurn: Option.Option<ToolApprovalTurn>;
  readonly inputTurn: Option.Option<McpInputTurn>;
  readonly composioConnections: ComposioConnectionsRead;
  readonly mcpConnector: (
    connectorId: string,
  ) => Effect.Effect<Option.Option<LoadedMcpConnector>, McpConnectorLoadError>;
}

export interface ExecuteItemContext {
  readonly run: ExecuteRun;
  readonly index: number;
  readonly input: ExecuteItemInput;
}

export interface McpItemOptions {
  readonly context: ExecuteItemContext;
  readonly ref: McpToolRef;
  readonly agentTool: McpAgentTool;
  readonly item: ConnectorExecuteItem;
}
