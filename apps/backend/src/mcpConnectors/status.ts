import type { SetMcpConnectorEnabledPayload } from "./schemas";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  connectorStatusFor,
  decodeToolSnapshot,
} from "@reintersect/effect/services";
import { Effect } from "effect";
import { dbFailure } from "#apps/registry/access";
import { scheduleMcpConnectorToolsSync } from "#meilisearchSync";
import { loadWorkspaceConnector } from "./access";
import { CONNECTOR_ROW_SELECT, connectorSummaryOf } from "./dto";
import { McpConnectorManagedByAppError } from "./errors";

export const setMcpConnectorEnabled = Effect.fn("mcpConnectors.setEnabled")(function* ({
  connectorId,
  enabled,
}: typeof SetMcpConnectorEnabledPayload.Type) {
  const db = yield* PrismaService;

  const { connector } = yield* loadWorkspaceConnector(connectorId);
  const status = enabled
    ? connectorStatusFor("Active", decodeToolSnapshot(connector.toolSnapshot))
    : "Disabled";

  const updated = yield* db.mcpConnector
    .update({ where: { id: connectorId }, data: { status }, select: CONNECTOR_ROW_SELECT })
    .pipe(Effect.mapError(dbFailure("Failed to update the MCP server")));

  yield* scheduleMcpConnectorToolsSync([connectorId]);

  return connectorSummaryOf(updated);
});

export const removeMcpConnector = Effect.fn("mcpConnectors.remove")(function* (
  connectorId: string,
) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const { current, connector } = yield* loadWorkspaceConnector(connectorId);

  if (connector.appId !== null) return yield* new McpConnectorManagedByAppError({ connectorId });

  const connectionCount = yield* db.mcpConnection
    .count({ where: { connectorId } })
    .pipe(Effect.mapError(dbFailure("Failed to count MCP server connections")));

  yield* db.mcpConnector
    .delete({ where: { id: connectorId } })
    .pipe(Effect.mapError(dbFailure("Failed to remove the MCP server")));
  yield* scheduleMcpConnectorToolsSync([connectorId]);
  yield* analytics.sessionFromAuth(current).capture("mcp_connector_removed", {
    connector_id: connectorId,
    connector_kind: "custom",
    connection_count: connectionCount,
  });
});
