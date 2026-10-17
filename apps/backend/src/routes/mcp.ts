import { PrismaService } from "@reintersect/database";
import { NotFoundError } from "@reintersect/effect/errors";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Effect, Layer, Option } from "effect";
import { DbError } from "#errors/index";
import { McpWorkspace } from "#mcp/services/workspace";
import { CurrentSessionAndUser } from "#middleware/auth/definition";
import { toMcpConnections } from "#routes/mcp.utils";
import { McpRPC } from "#rpc";

export const McpRPCLive = McpRPC.toLayer(
  Effect.gen(function* () {
    yield* Effect.logTrace("Initializing McpRPC");

    const analytics = yield* AnalyticsService;

    return {
      SetMcpWorkspaceSelection: Effect.fn("mcp.setWorkspaceSelection")(
        function* ({ clientId, organizationId }) {
          const db = yield* PrismaService;
          const workspace = yield* McpWorkspace;
          const { user } = yield* CurrentSessionAndUser;

          const existing = yield* db.mcpWorkspaceSelection
            .findUnique({
              where: { userId_clientId: { userId: user.id, clientId } },
              select: { id: true },
            })
            .pipe(
              Effect.mapError(
                (originalError) =>
                  new DbError({ message: "Failed to look up the MCP connection", originalError }),
              ),
              Effect.map(Option.fromNullable),
            );

          const binding = yield* workspace.set({ userId: user.id, clientId, organizationId });

          yield* analytics
            .forSubject({ userId: user.id, memberId: binding.memberId, orgId: binding.orgId })
            .capture("mcp_client_connected", {
              mcp_client_id: clientId,
              target_workspace_id: organizationId,
              is_rebind: Option.isSome(existing),
            });

          return { organizationId: binding.orgId };
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle mcp.setWorkspaceSelection", { cause: e }),
        ),
      ),
      GetMcpClientInfo: Effect.fn("mcp.getClientInfo")(
        function* ({ clientId }) {
          const db = yield* PrismaService;

          yield* CurrentSessionAndUser;

          const application = yield* db.oAuthApplication
            .findUnique({ where: { clientId }, select: { name: true, icon: true } })
            .pipe(
              Effect.mapError(
                (originalError) =>
                  new DbError({ message: "Failed to look up OAuth client", originalError }),
              ),
              Effect.map(Option.fromNullable),
            );

          return yield* Option.match(application, {
            onNone: () => new NotFoundError({ message: "Unknown OAuth client" }),
            onSome: Effect.succeed,
          });
        },
        Effect.onError((e) => Effect.logError("Failed to handle mcp.getClientInfo", { cause: e })),
      ),
      ListMcpConnections: Effect.fn("mcp.listConnections")(
        function* () {
          const db = yield* PrismaService;
          const { user } = yield* CurrentSessionAndUser;

          const selections = yield* db.mcpWorkspaceSelection
            .findMany({
              where: { userId: user.id },
              select: {
                clientId: true,
                clientName: true,
                clientVersion: true,
                lastUsedAt: true,
                createdAt: true,
                client: { select: { name: true, icon: true } },
              },
              orderBy: { createdAt: "desc" },
            })
            .pipe(
              Effect.mapError(
                (originalError) =>
                  new DbError({ message: "Failed to list MCP connections", originalError }),
              ),
            );

          if (selections.length === 0) return [];

          const tokens = yield* db.oAuthAccessToken
            .findMany({
              where: {
                userId: user.id,
                clientId: { in: Array.map(selections, (selection) => selection.clientId) },
              },
              select: { clientId: true, refreshTokenExpiresAt: true },
            })
            .pipe(
              Effect.mapError(
                (originalError) =>
                  new DbError({ message: "Failed to read MCP connection tokens", originalError }),
              ),
            );

          const now = yield* Clock.currentTimeMillis;

          return toMcpConnections({ now, selections, tokens });
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle mcp.listConnections", { cause: e }),
        ),
      ),
      DisconnectMcpClient: Effect.fn("mcp.disconnectClient")(
        function* ({ clientId }) {
          const db = yield* PrismaService;
          const workspace = yield* McpWorkspace;
          const { user } = yield* CurrentSessionAndUser;

          const selection = yield* db.mcpWorkspaceSelection
            .findUnique({
              where: { userId_clientId: { userId: user.id, clientId } },
              select: { id: true },
            })
            .pipe(
              Effect.mapError(
                (originalError) =>
                  new DbError({ message: "Failed to look up the MCP connection", originalError }),
              ),
              Effect.map(Option.fromNullable),
              Effect.flatMap(
                Option.match({
                  onNone: () => new NotFoundError({ message: "Unknown MCP connection" }),
                  onSome: Effect.succeed,
                }),
              ),
            );

          yield* db
            .$transaction(
              Effect.gen(function* () {
                yield* db.oAuthAccessToken.deleteMany({
                  where: { userId: user.id, clientId },
                });
                yield* db.oAuthConsent.deleteMany({ where: { userId: user.id, clientId } });
                yield* db.mcpWorkspaceSelection.delete({ where: { id: selection.id } });
              }),
            )
            .pipe(
              Effect.mapError(
                (originalError) =>
                  new DbError({ message: "Failed to disconnect the MCP client", originalError }),
              ),
            );

          yield* workspace.clear({ userId: user.id, clientId });

          yield* analytics
            .forSubject({ userId: user.id })
            .capture("mcp_client_disconnected", { mcp_client_id: clientId });
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle mcp.disconnectClient", { cause: e }),
        ),
      ),
    };
  }),
).pipe(Layer.provide(McpWorkspace.DefaultWithoutDependencies));
