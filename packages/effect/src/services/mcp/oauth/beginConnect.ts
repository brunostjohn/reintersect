import type { BeginMcpConnectOptions, McpAuthorizationDiscovery } from "./types";
import {
  computeScopeUnion,
  isStrictScopeSuperset,
  startAuthorization,
} from "@modelcontextprotocol/client";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { McpOAuthClient } from "./clientIdentity";
import { databaseUnavailable } from "./connectionStore";
import { MCP_OAUTH_OFFLINE_ACCESS_SCOPE } from "./constants";
import { discoverAuthorization } from "./discovery";
import {
  McpConnectorNotFoundError,
  McpConnectorUnavailableError,
  McpOAuthDiscoveryError,
} from "./errors";
import { generateOAuthState, putPendingConnect } from "./pending";
import { resolveClient } from "./registration";
import { callOAuthSdk } from "./sdk";

interface RequestedScopeOptions {
  readonly granted: ReadonlyArray<string>;
  readonly requested: string | undefined;
  readonly discovery: McpAuthorizationDiscovery;
}

const requestedScopeFor = ({ granted, requested, discovery }: RequestedScopeOptions) => {
  const supported = discovery.scopesSupported.join(" ");
  const offline = (discovery.authorizationServer.scopes_supported ?? []).includes(
    MCP_OAUTH_OFFLINE_ACCESS_SCOPE,
  );

  return Option.fromNullable(computeScopeUnion(granted.join(" "), requested || supported)).pipe(
    Option.map((scope) =>
      offline ? (computeScopeUnion(scope, MCP_OAUTH_OFFLINE_ACCESS_SCOPE) ?? scope) : scope,
    ),
    Option.getOrUndefined,
  );
};

export const beginConnect = Effect.fn("mcpOAuth.beginConnect")(function* (
  options: BeginMcpConnectOptions,
) {
  const db = yield* PrismaService;
  const identity = yield* McpOAuthClient;

  const { connectorId, memberId } = options;
  const connector = yield* db.mcpConnector
    .findFirst({
      where: { id: connectorId, organizationId: options.organizationId },
      select: {
        url: true,
        appId: true,
        issuer: true,
        status: true,
        registrationMode: true,
        staticClientId: true,
      },
    })
    .pipe(
      Effect.mapError(databaseUnavailable),
      Effect.flatMap(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new McpConnectorNotFoundError({ connectorId })),
      ),
    );

  if (connector.status === "Disabled")
    return yield* new McpConnectorUnavailableError({ connectorId, reason: "Disabled" });
  if (connector.registrationMode === "ReintersectAuth") return { _tag: "Ready" as const };

  const existing = yield* db.mcpConnection
    .findUnique({
      where: { connectorId_memberId: { connectorId, memberId } },
      select: { grantedScopes: true },
    })
    .pipe(Effect.mapError(databaseUnavailable), Effect.map(Option.fromNullable));
  const discovery = yield* discoverAuthorization(connector.url);
  const { issuer } = discovery.authorizationServer;

  if (connector.issuer !== null && connector.issuer !== issuer)
    return yield* new McpOAuthDiscoveryError({ reason: "AuthorizationServerChanged" });

  const client = yield* resolveClient({ connector, discovery });
  const granted = Option.match(existing, { onNone: () => [], onSome: (row) => row.grantedScopes });
  const requestedScope = requestedScopeFor({ granted, requested: options.scope, discovery });
  const state = yield* generateOAuthState;

  const started = yield* callOAuthSdk("mcpOAuth.startAuthorization", () =>
    startAuthorization(discovery.authorizationServerUrl, {
      metadata: discovery.authorizationServer,
      clientInformation: { client_id: client.clientId },
      redirectUrl: identity.redirectUri,
      scope: requestedScope,
      state,
      resource: discovery.resource,
    }),
  ).pipe(
    Effect.mapError(() => new McpOAuthDiscoveryError({ reason: "AuthorizationCodeUnsupported" })),
  );

  yield* putPendingConnect(state, {
    authorizationServerUrl: discovery.authorizationServerUrl,
    authorizationServer: discovery.authorizationServer,
    resource: discovery.resource,
    client,
    memberId,
    userId: options.userId,
    organizationId: options.organizationId,
    connectorId,
    connectorKind: connector.appId === null ? "custom" : "app",
    codeVerifier: started.codeVerifier,
    requestedScope,
    reconnect: Option.isSome(existing),
    scopeWidened:
      options.scope !== undefined && isStrictScopeSuperset(options.scope, granted.join(" ")),
    conversationId: options.conversationId,
    toolCallId: options.toolCallId,
    returnTo: options.returnTo,
  });

  return { _tag: "Authorize" as const, authorizationUrl: started.authorizationUrl.href, state };
});
