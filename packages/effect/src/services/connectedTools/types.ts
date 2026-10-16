export type JsonSchema = Readonly<Record<string, unknown>>;

export interface ComposioToolRef {
  readonly source: "composio";
  readonly slug: string;
  readonly toolkit: string;
  readonly version: string;
  readonly readOnly: boolean;
  readonly destructive: boolean;
  readonly noAuth: boolean;
  readonly inputSchema: JsonSchema;
}

export interface McpToolRef {
  readonly source: "mcp";
  readonly slug: string;
  readonly connectorId: string;
  readonly connectorName: string;
  readonly toolName: string;
  readonly readOnly: boolean;
  readonly destructive: boolean;
  readonly requiresApproval: boolean;
  readonly inputSchema: JsonSchema;
}

export type ConnectedToolRef = ComposioToolRef | McpToolRef;

export interface ConnectedToolActor {
  readonly memberId: string;
  readonly orgId: string;
}

export type ConnectedToolAuth = "user" | "workspace";

export type ConnectedToolScope = "personal" | "workspace";
