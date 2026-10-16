import { m } from "@reintersect/copy/messages";
import { Option, Record } from "effect";
import { API_URL, DASHBOARD_URL } from "$lib/constants";

const MCP_CONNECT_PATH = "/integrations/mcp/connect";

const MCP_CONNECT_STATUS_PARAM = "mcpConnect";

const MCP_CONNECT_CONNECTOR_PARAM = "connector";

const MCP_CONNECT_REASON_PARAM = "reason";

const LANDING_PARAMS = [
  MCP_CONNECT_STATUS_PARAM,
  MCP_CONNECT_CONNECTOR_PARAM,
  MCP_CONNECT_REASON_PARAM,
] as const;

export type McpConnectLanding =
  | { readonly kind: "connected" }
  | { readonly kind: "failed"; readonly reason: string | null };

export interface McpConnectHrefOptions {
  readonly connectorId: string;
  readonly returnTo: string;
  readonly scope?: string;
  readonly turn?: { readonly conversationId: string; readonly toolCallId: string };
}

const pathOf = (url: URL) => `${url.pathname}${url.search}${url.hash}`;

const returnToFor = (returnTo: string, connectorId: string) => {
  const url = new URL(returnTo, DASHBOARD_URL);

  url.searchParams.set(MCP_CONNECT_CONNECTOR_PARAM, connectorId);

  return pathOf(url);
};

export const mcpConnectHref = ({ connectorId, returnTo, scope, turn }: McpConnectHrefOptions) =>
  `${API_URL}${MCP_CONNECT_PATH}?${new URLSearchParams({
    connectorId,
    ...turn,
    ...(scope === undefined ? {} : { scope }),
    returnTo: returnToFor(returnTo, connectorId),
  }).toString()}`;

export const withoutMcpConnectParams = (url: URL) => {
  const next = new URL(url);

  for (const param of LANDING_PARAMS) next.searchParams.delete(param);

  return next;
};

export const mcpConnectReturnPath = (url: URL) => pathOf(withoutMcpConnectParams(url));

export const mcpConnectLandingOf = (
  searchParams: URLSearchParams,
  connectorId: string,
): Option.Option<McpConnectLanding> => {
  const status = searchParams.get(MCP_CONNECT_STATUS_PARAM);

  if (searchParams.get(MCP_CONNECT_CONNECTOR_PARAM) !== connectorId) return Option.none();
  if (status === "connected") return Option.some({ kind: "connected" });
  if (status === "failed") {
    return Option.some({ kind: "failed", reason: searchParams.get(MCP_CONNECT_REASON_PARAM) });
  }

  return Option.none();
};

const FAILURE_LINES: Record.ReadonlyRecord<string, () => string> = {
  "access-denied": () => m.mcp_connectors_agent_failed_declined(),
  "authorization-rejected": () => m.mcp_connectors_agent_failed_rejected(),
  "connector-not-found": () => m.mcp_connectors_not_found(),
  "connector-unavailable": () => m.mcp_connectors_agent_failed_unavailable(),
  "discovery-failed": () => m.mcp_connectors_agent_failed_sign_in(),
  "registration-failed": () => m.mcp_connectors_agent_failed_sign_in(),
  "issuer-mismatch": () => m.mcp_connectors_agent_failed_sign_in(),
  "exchange-failed": () => m.mcp_connectors_agent_failed_sign_in(),
  "state-invalid": () => m.mcp_connectors_agent_failed_expired(),
  "session-mismatch": () => m.mcp_connectors_agent_failed_expired(),
};

export const mcpConnectFailureLine = (reason: string | null) =>
  Option.fromNullable(reason).pipe(
    Option.flatMap((key) => Record.get(FAILURE_LINES, key)),
    Option.match({
      onNone: () => m.mcp_connectors_agent_failed_generic(),
      onSome: (line) => line(),
    }),
  );
