import { PrismaService } from "@reintersect/database";
import { AnalyticsService, McpConnectorNotFoundError } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { dbFailure, requireAppsAccess } from "#apps/registry/access";

export const disconnectMcpConnection = Effect.fn("mcpConnectors.disconnect")(function* (
  connectorId: string,
) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const current = yield* requireAppsAccess;

  const connector = yield* db.mcpConnector
    .findFirst({
      where: { id: connectorId, organizationId: current.org.id },
      select: { id: true, appId: true },
    })
    .pipe(
      Effect.mapError(dbFailure("Failed to load the MCP server")),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new McpConnectorNotFoundError({ connectorId })),
      ),
    );
  const deleted = yield* db.mcpConnection
    .deleteMany({ where: { connectorId, memberId: current.member.id } })
    .pipe(Effect.mapError(dbFailure("Failed to disconnect the MCP server")));

  if (deleted.count === 0) return;

  yield* analytics.sessionFromAuth(current).capture("mcp_connection_disconnected", {
    connector_id: connectorId,
    connector_kind: connector.appId === null ? "custom" : "app",
  });
});
