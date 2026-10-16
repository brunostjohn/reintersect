import type { StartMcpConnectionPayload } from "./schemas";
import { PrismaService } from "@reintersect/database";
import { McpConnectorNotFoundError } from "@reintersect/effect/services";
import { McpOAuthStorageError } from "@reintersect/effect/services/mcpOAuthErrors";
import { backendUrl } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";
import { dbFailure, requireAppsAccess } from "#apps/registry/access";
import { putOneTime } from "#connect/oneTimeStore";
import { MCP_APP_CONNECT_START_PATH, mcpAppConnectStarts } from "./appConnect";

export const startMcpConnection = Effect.fn("mcpConnectors.startConnection")(function* ({
  connectorId,
  scope,
  turn,
}: typeof StartMcpConnectionPayload.Type) {
  const db = yield* PrismaService;

  const current = yield* requireAppsAccess;

  yield* db.mcpConnector
    .findFirst({
      where: { id: connectorId, organizationId: current.org.id },
      select: { id: true },
    })
    .pipe(
      Effect.mapError(dbFailure("Failed to load the MCP server")),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new McpConnectorNotFoundError({ connectorId })),
      ),
    );

  const token = yield* putOneTime({
    store: mcpAppConnectStarts,
    value: {
      userId: current.user.id,
      memberId: current.member.id,
      organizationId: current.org.id,
      connectorId,
      scope,
      conversationId: turn?.conversationId,
      toolCallId: turn?.toolCallId,
    },
  }).pipe(
    Effect.catchTag("RedisError", () => Effect.fail(new McpOAuthStorageError({ store: "Redis" }))),
  );
  const url = new URL(MCP_APP_CONNECT_START_PATH, backendUrl);

  url.searchParams.set("token", token);

  return { url: url.href };
});
