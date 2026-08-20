import { backendUrl } from "@reintersect/effect/utils";

export const MCP_RESOURCE = `${backendUrl}/mcp`;
export const MCP_PROTECTED_RESOURCE_METADATA_URL = `${backendUrl}/.well-known/oauth-protected-resource/mcp`;
export const MISSING_CAPABILITY_TOOL_NAME = "GetMoreTools";
export const DEFECT_MESSAGE = "The tool call failed unexpectedly.";
export const NO_WORKSPACE_MESSAGE =
  "No workspace is selected for this connection. Call GetWorkspaces to list your workspaces, then SetWorkspace with the id you want to use.";
export const SUPPORTED_MCP_PROTOCOL_VERSIONS: ReadonlyArray<string> = [
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
  "2024-10-07",
];
