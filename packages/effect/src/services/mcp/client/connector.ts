import type { Prisma } from "@reintersect/database";
import type { McpClientConnector } from "./types";
import { isSpecType } from "@modelcontextprotocol/client";
import { PrismaService } from "@reintersect/database";
import { Effect, Option, Schema } from "effect";
import { databaseUnavailable } from "#services/mcp/oauth/connectionStore";
import { McpConnectorNotFoundError } from "#services/mcp/oauth/errors";
import { McpToolSnapshotSchema } from "./schemas";

export const MCP_CONNECTOR_SELECT = {
  id: true,
  organizationId: true,
  appId: true,
  slug: true,
  name: true,
  url: true,
  era: true,
  discoverResult: true,
  status: true,
  registrationMode: true,
  allowlist: true,
  toolSnapshot: true,
  toolSnapshotAt: true,
  updatedAt: true,
} as const;

export type McpConnectorRow = Prisma.McpConnectorGetPayload<{
  select: typeof MCP_CONNECTOR_SELECT;
}>;

export const decodeToolSnapshot = (snapshot: unknown) =>
  Schema.decodeUnknownOption(McpToolSnapshotSchema)(snapshot).pipe(Option.getOrElse(() => []));

export const clientConnectorOf = (row: McpConnectorRow): McpClientConnector => ({
  ...row,
  discoverResult: Option.liftPredicate(row.discoverResult, isSpecType.DiscoverResult),
  tools: decodeToolSnapshot(row.toolSnapshot),
  toolSnapshotAt: Option.fromNullable(row.toolSnapshotAt),
});

export const loadClientConnector = Effect.fn("mcpClient.loadConnector")(function* (
  connectorId: string,
) {
  const db = yield* PrismaService;

  const row = yield* db.mcpConnector
    .findUnique({ where: { id: connectorId }, select: MCP_CONNECTOR_SELECT })
    .pipe(
      Effect.mapError(databaseUnavailable),
      Effect.flatMap(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new McpConnectorNotFoundError({ connectorId })),
      ),
    );

  return clientConnectorOf(row);
});
