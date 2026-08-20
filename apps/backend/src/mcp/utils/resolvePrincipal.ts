import type { McpPrincipal, McpSession } from "#mcp/types";
import { HttpServerRequest } from "@effect/platform";
import { Clock, Effect, Option } from "effect";
import { McpWorkspace } from "#mcp/services/index";
import { SUPPORTED_MCP_PROTOCOL_VERSIONS } from "#mcp/utils/constants";
import { unauthorized, unsupportedProtocolVersion } from "#mcp/utils/rpcErrors";
import { BetterAuth } from "#services/index";

export const resolvePrincipal = Effect.fn("mcp.resolvePrincipal")(function* (
  clientNameFor: (clientId: string) => Effect.Effect<string | null>,
  mcpSession: Option.Option<McpSession>,
) {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const auth = yield* BetterAuth;
  const workspace = yield* McpWorkspace;

  const protocolVersion = request.headers["mcp-protocol-version"] ?? null;

  if (protocolVersion !== null && !SUPPORTED_MCP_PROTOCOL_VERSIONS.includes(protocolVersion)) {
    return yield* unsupportedProtocolVersion;
  }

  const session = yield* auth.mcp.getSession();

  if (session === null || !session.userId) {
    return yield* unauthorized;
  }

  const now = yield* Clock.currentTimeMillis;

  if (session.accessTokenExpiresAt.getTime() <= now) {
    return yield* unauthorized;
  }

  const binding = yield* workspace.resolve(session.userId, session.clientId);
  const registeredName = yield* clientNameFor(session.clientId).pipe(
    Effect.orElseSucceed(() => null),
  );
  const tokenId = "id" in session && typeof session.id === "string" ? session.id : null;
  const client = Option.getOrNull(mcpSession);

  yield* Effect.annotateCurrentSpan("mcp.client.id", session.clientId);
  yield* Effect.annotateCurrentSpan("user.id", session.userId);

  return {
    userId: session.userId,
    clientId: session.clientId,
    clientName: client?.clientName ?? registeredName,
    clientVersion: client?.clientVersion ?? null,
    sessionId: client?.sessionId ?? null,
    tokenId,
    scopes: session.scopes,
    protocolVersion,
    clientUserAgent: request.headers["user-agent"] ?? null,
    vendorClient: request.headers["x-anthropic-client"] ?? null,
    workspace: Option.getOrNull(binding),
  } satisfies McpPrincipal;
});
