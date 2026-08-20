import { PrismaService } from "@reintersect/database";
import { NotFoundError } from "@reintersect/effect/errors";
import { Effect, Layer, Option } from "effect";
import { DbError } from "#errors/index";
import { McpWorkspace } from "#mcp/services/index";
import { CurrentSessionAndUser } from "#middleware/index";
import { McpRPC } from "#rpc";

export const McpRPCLive = McpRPC.toLayer(
  Effect.gen(function* () {
    yield* Effect.logTrace("Initializing McpRPC");

    return {
      SetMcpWorkspaceSelection: Effect.fn("mcp.setWorkspaceSelection")(
        function* ({ clientId, organizationId }) {
          const workspace = yield* McpWorkspace;
          const { user } = yield* CurrentSessionAndUser;

          const binding = yield* workspace.set({ userId: user.id, clientId, organizationId });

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
    };
  }),
).pipe(Layer.provide(McpWorkspace.Default));
