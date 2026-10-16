import type { McpClientMode } from "./schemas";
import type { CompleteMcpConnectOptions } from "./types";
import {
  exchangeAuthorization,
  validateAuthorizationResponseIssuer,
} from "@modelcontextprotocol/client";
import { Clock, Effect, Match, Option } from "effect";
import { AnalyticsService } from "#services/analytics/index";
import { clientAuthentication, forgetRejectedRegistration } from "./clientAuthentication";
import { McpOAuthClient } from "./clientIdentity";
import { persistCredential } from "./connectionStore";
import { McpOAuthEgress } from "./egress";
import {
  McpOAuthAuthorizationDeniedError,
  McpOAuthExchangeError,
  McpOAuthIssuerMismatchError,
  McpOAuthSessionMismatchError,
  McpOAuthStateInvalidError,
  McpOAuthStorageError,
} from "./errors";
import { connectionLockKey, withMcpOAuthLock } from "./lock";
import { takePendingConnect } from "./pending";
import { callOAuthSdk } from "./sdk";
import { credentialFromTokens, isBearerToken } from "./tokens";

const ACCESS_DENIED = "access_denied";

const REGISTRATION_MODE_TO_WIRE = {
  Static: "static",
  Cimd: "cimd",
  Dcr: "dcr",
} as const satisfies Record<McpClientMode, string>;

const orFail = <A, E>(option: Option.Option<A>, failure: () => E) =>
  Option.match(option, { onNone: () => Effect.fail(failure()), onSome: Effect.succeed });

export const completeConnect = Effect.fn("mcpOAuth.completeConnect")(function* (
  options: CompleteMcpConnectOptions,
) {
  const egress = yield* McpOAuthEgress;
  const identity = yield* McpOAuthClient;
  const analytics = yield* AnalyticsService;

  const stateInvalid = () => new McpOAuthStateInvalidError();
  const state = yield* orFail(options.state, stateInvalid);
  const pending = yield* takePendingConnect(state).pipe(
    Effect.flatMap((found) => orFail(found, stateInvalid)),
  );

  if (pending.userId !== options.userId) return yield* new McpOAuthSessionMismatchError();

  const iss = Option.getOrUndefined(options.iss);
  const server = pending.authorizationServer;

  yield* Effect.try({
    try: () =>
      validateAuthorizationResponseIssuer({
        iss,
        expectedIssuer: server.issuer,
        issParameterSupported: server.authorization_response_iss_parameter_supported === true,
      }),
    catch: () => new McpOAuthIssuerMismatchError(),
  });

  if (Option.isSome(options.error)) {
    return yield* new McpOAuthAuthorizationDeniedError({
      reason: options.error.value === ACCESS_DENIED ? "AccessDenied" : "Rejected",
    });
  }

  const code = yield* orFail(
    options.code,
    () => new McpOAuthAuthorizationDeniedError({ reason: "Rejected" }),
  );
  const authentication = yield* clientAuthentication({
    connectorId: pending.connectorId,
    target: pending,
  });

  const tokens = yield* callOAuthSdk("mcpOAuth.exchangeAuthorization", () =>
    exchangeAuthorization(pending.authorizationServerUrl, {
      metadata: server,
      clientInformation: authentication.information,
      authorizationCode: code,
      iss,
      codeVerifier: pending.codeVerifier,
      redirectUri: identity.redirectUri,
      resource: pending.resource,
      addClientAuthentication: authentication.addClientAuthentication,
      fetchFn: egress.fetch,
    }),
  ).pipe(
    Effect.catchTag("McpOAuthSdkFailure", (failure) =>
      Match.value(failure.kind).pipe(
        Match.when("IssuerMismatch", () => Effect.fail(new McpOAuthIssuerMismatchError())),
        Match.when("Rejected", () =>
          Effect.zipRight(
            Effect.when(
              forgetRejectedRegistration(pending),
              () => failure.code === "invalid_client",
            ),
            Effect.fail(new McpOAuthExchangeError({ reason: "Rejected" })),
          ),
        ),
        Match.orElse(() => Effect.fail(new McpOAuthExchangeError({ reason: "Unreachable" }))),
      ),
    ),
  );

  if (!isBearerToken(tokens))
    return yield* new McpOAuthExchangeError({ reason: "UnsupportedTokenType" });

  const now = yield* Clock.currentTimeMillis;
  const credential = credentialFromTokens({
    target: pending,
    tokens,
    now,
    previousScope: pending.requestedScope,
  });
  const key = { connectorId: pending.connectorId, memberId: pending.memberId };

  const connection = yield* withMcpOAuthLock(
    connectionLockKey(key),
    persistCredential({ ...key, credential }),
  ).pipe(
    Effect.catchTag("McpOAuthLockTimeout", () =>
      Effect.fail(new McpOAuthStorageError({ store: "Redis" })),
    ),
  );

  yield* analytics
    .forSubject({
      memberId: pending.memberId,
      orgId: pending.organizationId,
      userId: pending.userId,
    })
    .capture("mcp_connection_connected", {
      connector_id: pending.connectorId,
      connection_id: connection.id,
      connector_kind: pending.connectorKind,
      registration_mode: REGISTRATION_MODE_TO_WIRE[pending.client.mode],
      reconnect: pending.reconnect,
      scope_widened: pending.scopeWidened,
      from_agent: pending.conversationId !== undefined,
    });

  return {
    connectionId: connection.id,
    connectorId: pending.connectorId,
    memberId: pending.memberId,
    conversationId: Option.fromNullable(pending.conversationId),
    toolCallId: Option.fromNullable(pending.toolCallId),
    returnTo: Option.fromNullable(pending.returnTo),
  };
});
