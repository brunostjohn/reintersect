import type { Tool } from "@effect/ai";
import type { InvocationMeta } from "@reintersect/effect/ai";
import type { JsonRpcMessageSchema, McpWorkspaceBindingSchema } from "#mcp/schema/index";

export type McpWorkspaceBinding = typeof McpWorkspaceBindingSchema.Type;

export type JsonRpcMessage = typeof JsonRpcMessageSchema.Type;

export interface McpSession {
  token: string;
  sessionId: string;
  clientName: string | null;
  clientVersion: string | null;
  minted: boolean;
}

export interface McpPrincipal {
  userId: string;
  clientId: string;
  clientName: string | null;
  clientVersion: string | null;
  sessionId: string | null;
  tokenId: string | null;
  scopes: string;
  protocolVersion: string | null;
  clientUserAgent: string | null;
  vendorClient: string | null;
  workspace: McpWorkspaceBinding | null;
  apiKeyAccess: "read" | "readWrite" | null;
  allowedTools: ReadonlyArray<string> | null;
}

export interface ToolDescriptor {
  [key: string]: unknown;
  name: string;
  title?: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  _meta?: InvocationMeta;
  source?: Tool.Any;
}
