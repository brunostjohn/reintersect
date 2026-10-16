import type { LoadedConnectionCredential } from "./connectionStore";
import type { McpConnectionReauthorizationReason } from "./errors";
import type { RefreshMcpConnectionOptions } from "./types";
import { refreshAuthorization } from "@modelcontextprotocol/client";
import { Clock, Effect, Match } from "effect";
import { clientAuthentication, forgetRejectedRegistration } from "./clientAuthentication";
import { loadConnectionCredential, markRefreshFailed, persistCredential } from "./connectionStore";
import { McpOAuthEgress } from "./egress";
import {
  McpConnectionReauthorizationRequiredError,
  McpOAuthRefreshContendedError,
  McpOAuthRefreshUnavailableError,
} from "./errors";
import { connectionLockKey, withMcpOAuthLock } from "./lock";
import { callOAuthSdk } from "./sdk";
import { credentialFromTokens, isCredentialSettled } from "./tokens";

const exchangeRefreshToken = Effect.fn("mcpOAuth.exchangeRefreshToken")(function* ({
  connection,
  credential,
}: LoadedConnectionCredential) {
  const egress = yield* McpOAuthEgress;

  const reauthorize = (reason: McpConnectionReauthorizationReason) =>
    markRefreshFailed(connection.id).pipe(
      Effect.andThen(
        Effect.fail(
          new McpConnectionReauthorizationRequiredError({ connectionId: connection.id, reason }),
        ),
      ),
    );
  const unavailable = new McpOAuthRefreshUnavailableError({ connectionId: connection.id });
  const { refreshToken } = credential;

  if (refreshToken === undefined) return yield* reauthorize("NoRefreshToken");

  const authentication = yield* clientAuthentication({
    connectorId: connection.connectorId,
    target: credential,
  }).pipe(Effect.catchTag("McpOAuthRegistrationError", () => reauthorize("RefreshRejected")));

  const tokens = yield* callOAuthSdk("mcpOAuth.refreshAuthorization", () =>
    refreshAuthorization(credential.authorizationServerUrl, {
      metadata: credential.authorizationServer,
      clientInformation: authentication.information,
      refreshToken,
      resource: credential.resource,
      addClientAuthentication: authentication.addClientAuthentication,
      fetchFn: egress.fetch,
    }),
  ).pipe(
    Effect.catchTag("McpOAuthSdkFailure", (failure) =>
      Match.value(failure.kind).pipe(
        Match.whenOr("Rejected", "IssuerMismatch", () =>
          Effect.zipRight(
            Effect.when(
              forgetRejectedRegistration(credential),
              () => failure.code === "invalid_client",
            ),
            reauthorize("RefreshRejected"),
          ),
        ),
        Match.orElse(() => Effect.fail(unavailable)),
      ),
    ),
  );

  const now = yield* Clock.currentTimeMillis;
  const next = credentialFromTokens({
    target: credential,
    tokens,
    now,
    previousRefreshToken: refreshToken,
    previousScope: credential.scope,
  });

  yield* persistCredential({
    connectorId: connection.connectorId,
    memberId: connection.memberId,
    credential: next,
  });

  return { connection, credential: next };
});

export const refreshConnection = Effect.fn("mcpOAuth.refreshConnection")(function* ({
  connectionId,
  rejectedToken,
}: RefreshMcpConnectionOptions) {
  const initial = yield* loadConnectionCredential(connectionId);

  const settledCredential = Effect.gen(function* () {
    const current = yield* loadConnectionCredential(connectionId);
    const now = yield* Clock.currentTimeMillis;

    return {
      current,
      settled: isCredentialSettled({ credential: current.credential, rejectedToken, now }),
    };
  });
  const refreshUnderLock = Effect.gen(function* () {
    const { current, settled } = yield* settledCredential;

    if (settled) return current;

    return yield* Effect.uninterruptible(exchangeRefreshToken(current));
  });
  const rereadOrFail = Effect.gen(function* () {
    const { current, settled } = yield* settledCredential;

    if (settled) return current;

    return yield* new McpOAuthRefreshContendedError({ connectionId });
  });

  return yield* withMcpOAuthLock(connectionLockKey(initial.connection), refreshUnderLock).pipe(
    Effect.catchTag("McpOAuthLockTimeout", () => rereadOrFail),
  );
});
