import type { ReintersectAppOAuthTokenPayloadSchema } from "@reintersect/api/apps";
import { ReintersectAppOAuthInvalidGrantError } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { isLiveAppInstall } from "@reintersect/effect/services";
import { Array, Effect, Option, Redacted } from "effect";
import { reintersectApiErrorFields } from "#public/errors";
import { consumeAuthorizationCode, pkceMatches } from "./authorizationCode";
import { appAuthenticationUnavailable, authenticateAppClient } from "./client";
import { consumeTokenIssueBudget, OAUTH_CODE_EXCHANGES_PER_CLIENT } from "./tokenResponses";

type TokenRequest = typeof ReintersectAppOAuthTokenPayloadSchema.Type;

const INSTALL_INACTIVE = "The install for this authorization code is no longer active.";

const invalidGrant = (description: string) =>
  new ReintersectAppOAuthInvalidGrantError({
    ...reintersectApiErrorFields(description),
    error: "invalid_grant",
    error_description: description,
  });

export const exchangeAuthorizationCode = Effect.fn("apps.oauth.exchangeCode")(function* (
  request: TokenRequest,
) {
  const db = yield* PrismaService;

  const client = yield* authenticateAppClient({
    db,
    clientId: request.client_id,
    clientSecret: Redacted.make(request.client_secret),
  });

  yield* consumeTokenIssueBudget({
    key: `oauth:${client.clientId}`,
    limit: OAUTH_CODE_EXCHANGES_PER_CLIENT,
  });

  const grant = yield* consumeAuthorizationCode({
    appId: client.appId,
    code: Redacted.make(request.code),
  }).pipe(Effect.mapError(appAuthenticationUnavailable));

  if (Option.isNone(grant)) {
    return yield* invalidGrant("The authorization code is invalid, expired or already used.");
  }

  if (grant.value.redirectUri !== request.redirect_uri) {
    return yield* invalidGrant("The redirect URI does not match the authorization request.");
  }

  if (!pkceMatches({ verifier: request.code_verifier, challenge: grant.value.codeChallenge })) {
    return yield* invalidGrant("The code verifier does not match the code challenge.");
  }

  if (grant.value.installId === null) return yield* invalidGrant(INSTALL_INACTIVE);

  const install = yield* db.appInstall
    .findFirst({
      where: { id: grant.value.installId, appId: client.appId },
      select: { id: true, organizationId: true, status: true, scopes: true },
    })
    .pipe(Effect.mapError(appAuthenticationUnavailable));

  if (install === null || !isLiveAppInstall(install.status)) {
    return yield* invalidGrant(INSTALL_INACTIVE);
  }

  yield* Effect.annotateCurrentSpan("app.install_id", install.id);

  return {
    install_id: install.id,
    workspace_id: install.organizationId,
    scope: Array.join(install.scopes, " "),
  };
});
