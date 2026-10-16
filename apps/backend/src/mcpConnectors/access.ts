import { PrismaService } from "@reintersect/database";
import { McpConnectorNotFoundError } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { dbFailure, isWorkspaceManager, requireAppsAccess } from "#apps/registry/access";
import { UnauthorizedError } from "#errors/index";
import { CONNECTOR_ROW_SELECT } from "./dto";

export const requireConnectorAdmin = Effect.gen(function* () {
  const current = yield* requireAppsAccess;

  if (!isWorkspaceManager(current.member)) {
    return yield* new UnauthorizedError({
      message: "Only workspace owners and admins can manage MCP servers",
    });
  }

  return current;
});

export const loadWorkspaceConnector = Effect.fn("mcpConnectors.loadConnector")(function* (
  connectorId: string,
) {
  const db = yield* PrismaService;

  const current = yield* requireConnectorAdmin;
  const connector = yield* db.mcpConnector
    .findFirst({
      where: { id: connectorId, organizationId: current.org.id },
      select: CONNECTOR_ROW_SELECT,
    })
    .pipe(
      Effect.mapError(dbFailure("Failed to load the MCP server")),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new McpConnectorNotFoundError({ connectorId })),
      ),
    );

  return { current, connector };
});
