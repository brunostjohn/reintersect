import type { McpPrincipal, McpSession } from "#mcp/types";
import { HttpServerRequest } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { AGENT_RECALL_TOKEN_PREFIX } from "@reintersect/effect/utils";
import { Clock, Effect, Option, Redacted } from "effect";
import { McpWorkspace } from "#mcp/services/workspace";
import { SUPPORTED_MCP_PROTOCOL_VERSIONS } from "#mcp/utils/constants";
import { recallTokenPrincipal } from "#mcp/utils/recallTokenPrincipal";
import { unauthorized, unsupportedProtocolVersion } from "#mcp/utils/rpcErrors";
import { authenticateApiKey } from "#public/auth/principal";
import { BetterAuth } from "#services/index";

export const API_KEY_CLIENT_ID = "api-key";
const API_KEY_CLIENT_NAME = "API key";
const API_KEY_PREFIX = "rei_";

const bearerToken = (authorization: string | undefined, prefix: string) =>
  Option.fromNullable(authorization).pipe(
    Option.filter((value) => value.startsWith(`Bearer ${prefix}`)),
    Option.map((value) => Redacted.make(value.slice("Bearer ".length))),
  );

interface ApiKeyPrincipalOptions {
  readonly client: McpSession | null;
  readonly clientUserAgent: string | null;
  readonly protocolVersion: string | null;
  readonly token: Redacted.Redacted;
  readonly vendorClient: string | null;
}

const apiKeyPrincipal = Effect.fn("mcp.resolvePrincipal.apiKey")(function* ({
  client,
  clientUserAgent,
  protocolVersion,
  token,
  vendorClient,
}: ApiKeyPrincipalOptions) {
  const auth = yield* BetterAuth;
  const db = yield* PrismaService;

  const principal = yield* authenticateApiKey({ auth, db, requiredAccess: "read", token });

  yield* Effect.annotateCurrentSpan("mcp.client.id", API_KEY_CLIENT_ID);
  yield* Effect.annotateCurrentSpan("user.id", principal.userId);

  return {
    userId: principal.userId,
    clientId: API_KEY_CLIENT_ID,
    clientName: client?.clientName ?? API_KEY_CLIENT_NAME,
    clientVersion: client?.clientVersion ?? null,
    sessionId: client?.sessionId ?? null,
    tokenId: principal.apiKeyId,
    scopes: principal.access,
    protocolVersion,
    clientUserAgent,
    vendorClient,
    workspace: {
      userId: principal.userId,
      memberId: principal.memberId,
      orgId: principal.workspaceId,
    },
    apiKeyAccess: principal.access,
    allowedTools: null,
  } satisfies McpPrincipal;
});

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

  const client = Option.getOrNull(mcpSession);
  const clientUserAgent = request.headers["user-agent"] ?? null;
  const vendorClient = request.headers["x-anthropic-client"] ?? null;
  const recallToken = bearerToken(request.headers.authorization, AGENT_RECALL_TOKEN_PREFIX);
  const apiKey = bearerToken(request.headers.authorization, API_KEY_PREFIX);

  if (Option.isSome(recallToken)) {
    return yield* recallTokenPrincipal({
      client,
      clientUserAgent,
      protocolVersion,
      token: recallToken.value,
      vendorClient,
    }).pipe(Effect.catchAll(() => unauthorized));
  }

  if (Option.isSome(apiKey)) {
    return yield* apiKeyPrincipal({
      client,
      clientUserAgent,
      protocolVersion,
      token: apiKey.value,
      vendorClient,
    }).pipe(Effect.catchAll(() => unauthorized));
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
    clientUserAgent,
    vendorClient,
    workspace: Option.getOrNull(binding),
    apiKeyAccess: null,
    allowedTools: null,
  } satisfies McpPrincipal;
});
