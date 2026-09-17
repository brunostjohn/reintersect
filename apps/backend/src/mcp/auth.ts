import type { McpPrincipal } from "#mcp/types";
import { HttpLayerRouter, HttpServerResponse } from "@effect/platform";
import { MCP_SESSION_HEADER } from "@posthog/mcp";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { currentMcpPrincipal } from "#mcp/principal";
import { McpAnalytics, McpWorkspace } from "#mcp/services/index";
import {
  internalError,
  observeHandshake,
  readJsonRpcMessages,
  recordActivity,
  resolvePrincipal,
  resolveSession,
  withMcpRequestSpan,
} from "#mcp/utils/index";
import { BetterAuth } from "#services/index";

export const McpAuth = HttpLayerRouter.middleware(
  Effect.gen(function* () {
    const analytics = yield* McpAnalytics;
    const workspace = yield* McpWorkspace;
    const betterAuth = yield* BetterAuth;
    const db = yield* PrismaService;

    const clientNameFor = yield* Effect.cachedFunction((clientId: string) =>
      db.oAuthApplication.findUnique({ where: { clientId }, select: { name: true } }).pipe(
        Effect.map((application) => application?.name ?? null),
        Effect.orElseSucceed(() => null),
      ),
    );

    return (httpEffect) =>
      Effect.gen(function* () {
        const messages = yield* readJsonRpcMessages;
        const session = yield* resolveSession(messages);

        const outcome = yield* resolvePrincipal(clientNameFor, session).pipe(
          Effect.catchAll(() => internalError),
        );

        if (HttpServerResponse.isServerResponse(outcome)) {
          return outcome;
        }

        yield* observeHandshake(outcome, messages).pipe(
          Effect.catchAll((error) =>
            Effect.logDebug("Failed to observe MCP handshake", { cause: error }),
          ),
        );

        yield* recordActivity(outcome).pipe(
          Effect.provideService(PrismaService, db),
          Effect.catchAllCause((cause) =>
            Effect.logDebug("Failed to record MCP client activity", { cause }),
          ),
        );

        const response = yield* httpEffect.pipe(
          Effect.locally(currentMcpPrincipal, Option.some<McpPrincipal>(outcome)),
          withMcpRequestSpan(messages, outcome),
        );
        const normalizedResponse =
          messages.length > 0 &&
          Array.every(messages, ({ id, method }) => id === undefined && method !== undefined)
            ? HttpServerResponse.empty({ status: 202 })
            : response;

        if (Option.isNone(session) || !session.value.minted) {
          return normalizedResponse;
        }

        return HttpServerResponse.setHeader(
          normalizedResponse,
          MCP_SESSION_HEADER,
          session.value.token,
        );
      }).pipe(
        Effect.provideService(McpAnalytics, analytics),
        Effect.provideService(McpWorkspace, workspace),
        Effect.provideService(BetterAuth, betterAuth),
        Effect.provideService(PrismaService, db),
        Effect.scoped,
      );
  }),
);
