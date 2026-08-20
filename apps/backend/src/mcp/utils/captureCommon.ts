import type { McpPrincipal } from "#mcp/types";

export const captureCommon = (principal: McpPrincipal) => ({
  distinctId: principal.userId,
  sessionId: principal.sessionId ?? principal.tokenId ?? undefined,
  protocolVersion: principal.protocolVersion ?? undefined,
  clientUserAgent: principal.clientUserAgent ?? undefined,
  vendorClient: principal.vendorClient ?? undefined,
  groups: principal.workspace ? { organization: principal.workspace.orgId } : undefined,
  properties: {
    ...(principal.clientName ? { $mcp_client_name: principal.clientName } : {}),
    ...(principal.clientVersion ? { $mcp_client_version: principal.clientVersion } : {}),
  },
});
