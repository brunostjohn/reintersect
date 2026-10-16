import type { PrismaService } from "@reintersect/database";
import type { McpSessionOptions } from "./types";
import { Effect } from "effect";
import { AppTokenIssuer } from "#services/apps/signing/tokenIssuer";
import { McpCredentials } from "#services/mcp/oauth/credentials";
import { McpClientEgress } from "./egress";
import { openMcpSession } from "./session";

type McpAppClientsContext = PrismaService | McpCredentials | McpClientEgress | AppTokenIssuer;

export class McpAppClients extends Effect.Service<McpAppClients>()(
  "@reintersect/effect/McpAppClients",
  {
    dependencies: [McpClientEgress.Default, McpCredentials.Default, AppTokenIssuer.Default],
    effect: Effect.gen(function* () {
      const context = yield* Effect.context<McpAppClientsContext>();

      return {
        session: (options?: McpSessionOptions) =>
          openMcpSession(options).pipe(Effect.provide(context)),
      };
    }),
  },
) {}
