import type { McpConnectionState, MyMcpConnection, WorkspaceMcpConnector } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import { allowedCount, mcpToolsOf, toolsNeedingReview } from "./mcpTools";

type McpConnectorStatusRow = Pick<
  WorkspaceMcpConnector,
  "url" | "status" | "toolSnapshot" | "toolSnapshotAt" | "allowlist"
>;

export const mcpServerHref = (connectorId: string) =>
  `/settings/workspace/integrations/mcp/${connectorId}`;

export const hostOf = (url: string) =>
  Option.liftThrowable(() => new URL(url).host)().pipe(Option.getOrElse(() => url));

const siteOf = (url: string) =>
  Option.liftThrowable(() => new URL(url).hostname)().pipe(
    Option.map((hostname) => Array.join(Array.takeRight(hostname.split("."), 2), ".")),
  );

export const mcpSignInOf = (connector: Pick<WorkspaceMcpConnector, "url" | "issuer">) =>
  Option.map(Option.fromNullable(connector.issuer), (issuer) => ({
    host: hostOf(issuer),
    elsewhere: !Option.exists(
      Option.all([siteOf(issuer), siteOf(connector.url)]),
      ([signIn, server]) => signIn === server,
    ),
  }));

export const mcpToolsOfConnector = (
  connector: Pick<WorkspaceMcpConnector, "toolSnapshot" | "allowlist">,
) => mcpToolsOf({ toolSnapshot: connector.toolSnapshot, allowlist: connector.allowlist });

export const mcpConnectionStateOf = (
  connection: Pick<MyMcpConnection, "refreshFailedAt"> | undefined,
): McpConnectionState => {
  if (connection === undefined) return "none";
  if (connection.refreshFailedAt !== null) return "expired";

  return "connected";
};

const statusLine = (connector: McpConnectorStatusRow) => {
  if (connector.status === "Disabled") return m.mcp_connectors_row_off();
  if (connector.toolSnapshotAt === null) return m.mcp_connectors_row_no_tools();

  const tools = mcpToolsOfConnector(connector);
  const review = toolsNeedingReview(tools);

  if (Array.isNonEmptyReadonlyArray(review)) {
    return m.mcp_connectors_row_needs_review({ count: review.length });
  }

  return m.mcp_connectors_row_tools_on({ on: allowedCount(tools), total: tools.length });
};

export const mcpServerRowDetail = (connector: McpConnectorStatusRow) =>
  m.mcp_connectors_row_detail({ host: hostOf(connector.url), status: statusLine(connector) });

export const mcpServerTone = (connector: McpConnectorStatusRow) =>
  connector.status === "AwaitingReconsent" ? ("warning" as const) : ("neutral" as const);
