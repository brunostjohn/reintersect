import type { McpOAuthDiscoveryFailure } from "./errors";
import type { McpOAuthSdkFailure } from "./sdk";
import {
  checkResourceAllowed,
  discoverAuthorizationServerMetadata,
  discoverOAuthProtectedResourceMetadata,
  resourceUrlFromServerUrl,
} from "@modelcontextprotocol/client";
import { Array, Effect, Match, Option, Schema } from "effect";
import { MCP_OAUTH_CODE_RESPONSE_TYPE, MCP_OAUTH_PKCE_METHOD } from "./constants";
import { McpOAuthEgress } from "./egress";
import { McpOAuthDiscoveryError } from "./errors";
import { AuthorizationServerSnapshotSchema } from "./schemas";
import { callOAuthSdk } from "./sdk";

const discoveryFailed = (reason: McpOAuthDiscoveryFailure) =>
  new McpOAuthDiscoveryError({ reason });

const failedStep = (fallback: McpOAuthDiscoveryFailure) => (failure: McpOAuthSdkFailure) =>
  discoveryFailed(
    Match.value(failure.kind).pipe(
      Match.when("Blocked", () => "BlockedAddress" as const),
      Match.when("Insecure", () => "InsecureEndpoint" as const),
      Match.when("IssuerMismatch", () => "IssuerMismatch" as const),
      Match.orElse(() => fallback),
    ),
  );

export const discoverAuthorization = Effect.fn("mcpOAuth.discoverAuthorization")(function* (
  serverUrl: string,
) {
  const egress = yield* McpOAuthEgress;

  const resourceMetadata = yield* callOAuthSdk("mcpOAuth.discoverProtectedResource", () =>
    discoverOAuthProtectedResourceMetadata(serverUrl, undefined, egress.fetch),
  ).pipe(Effect.mapError(failedStep("ProtectedResourceMetadataMissing")));

  const allowed = checkResourceAllowed({
    requestedResource: resourceUrlFromServerUrl(serverUrl),
    configuredResource: resourceMetadata.resource,
  });

  if (!allowed) return yield* discoveryFailed("ResourceMismatch");

  const authorizationServerUrl = yield* Array.head(
    resourceMetadata.authorization_servers ?? [],
  ).pipe(
    Option.match({
      onNone: () => Effect.fail(discoveryFailed("AuthorizationServerMissing")),
      onSome: Effect.succeed,
    }),
  );

  const metadata = yield* callOAuthSdk("mcpOAuth.discoverAuthorizationServer", () =>
    discoverAuthorizationServerMetadata(authorizationServerUrl, { fetchFn: egress.fetch }),
  ).pipe(Effect.mapError(failedStep("AuthorizationServerMetadataMissing")));

  const authorizationServer = yield* Schema.decodeUnknown(AuthorizationServerSnapshotSchema)(
    metadata,
  ).pipe(Effect.mapError(() => discoveryFailed("AuthorizationServerMetadataMissing")));

  const pkceMethods = authorizationServer.code_challenge_methods_supported ?? [];
  const endpoints = [
    authorizationServer.authorization_endpoint,
    authorizationServer.token_endpoint,
  ];

  if (!authorizationServer.response_types_supported.includes(MCP_OAUTH_CODE_RESPONSE_TYPE))
    return yield* discoveryFailed("AuthorizationCodeUnsupported");
  if (!pkceMethods.includes(MCP_OAUTH_PKCE_METHOD))
    return yield* discoveryFailed("PkceUnsupported");
  if (!Array.every(endpoints, egress.isSecureEndpoint))
    return yield* discoveryFailed("InsecureEndpoint");

  return {
    authorizationServerUrl,
    authorizationServer,
    resource: resourceMetadata.resource,
    scopesSupported: resourceMetadata.scopes_supported ?? [],
  };
});
