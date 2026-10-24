import type { Option } from "effect";
import type { ProactiveReadSource } from "#schema/circleAgentNotepad";
import type { ConnectedToolActor, JsonSchema } from "#services/connectedTools/types";

export type ConnectedToolsMode = "attended" | "unattended";

export interface PersonalAllowlistEntry {
  readonly source: ProactiveReadSource;
  readonly key: string;
}

export type PersonalAllowlist = Option.Option<ReadonlyArray<PersonalAllowlistEntry>>;

export interface ConnectedToolsSearchActor extends ConnectedToolActor {
  readonly personalConnections?: boolean;
  readonly mcpConnectors?: boolean;
  readonly personalAllowlist?: PersonalAllowlist;
  readonly readOnly?: boolean;
}

export type ComposioAuthType = "user" | "workspace" | "both";

export interface ComposioToolkitConnection {
  readonly toolkit: string;
  readonly authType: ComposioAuthType;
  readonly personalAccountId: Option.Option<string>;
  readonly workspaceAccountId: Option.Option<string>;
}

export type ComposioConnections = ReadonlyMap<string, ComposioToolkitConnection>;

export interface McpRunnableTool {
  readonly slug: string;
  readonly documentId: string;
  readonly toolName: string;
  readonly description: string;
  readonly readOnly: boolean;
  readonly destructive: boolean;
  readonly requiresApproval: boolean;
  readonly inputSchema: JsonSchema;
}

export interface McpRunnableConnector {
  readonly connectorId: string;
  readonly slug: string;
  readonly name: string;
  readonly connected: boolean;
  readonly tools: ReadonlyArray<McpRunnableTool>;
}

export interface RunnableScope {
  readonly mode: ConnectedToolsMode;
  readonly readOnly?: boolean;
  readonly composio: ComposioConnections;
  readonly mcp: ReadonlyArray<McpRunnableConnector>;
}

export interface ToolkitHealth {
  readonly user: boolean;
  readonly workspace: boolean;
}

export type HealthByToolkit = ReadonlyMap<string, ToolkitHealth>;
