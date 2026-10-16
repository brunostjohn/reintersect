import {
  CurrentReintersectAppClient,
  ReintersectAppInstallNotFoundError,
  ReintersectAppInstallRevokedError,
} from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { AppTokenIssuer, isLiveAppInstall } from "@reintersect/effect/services";
import { Effect } from "effect";
import { reintersectApiErrorFields } from "#public/errors";
import { appAuthenticationUnavailable } from "./client";
import { consumeTokenIssueBudget, INSTALL_TOKENS_PER_CLIENT } from "./tokenResponses";

export const createInstallAccessToken = Effect.fn("apps.installs.createAccessToken")(function* (
  installId: string,
) {
  const db = yield* PrismaService;
  const issuer = yield* AppTokenIssuer;
  const client = yield* CurrentReintersectAppClient;

  yield* consumeTokenIssueBudget({
    key: `install:${client.clientId}`,
    limit: INSTALL_TOKENS_PER_CLIENT,
  });

  const install = yield* db.appInstall
    .findFirst({
      where: { id: installId, appId: client.appId },
      select: { id: true, organizationId: true, status: true, scopes: true },
    })
    .pipe(Effect.mapError(appAuthenticationUnavailable));

  if (install === null) {
    return yield* new ReintersectAppInstallNotFoundError({
      ...reintersectApiErrorFields("The install was not found.", ["installId"]),
      installId,
    });
  }

  if (!isLiveAppInstall(install.status)) {
    return yield* new ReintersectAppInstallRevokedError({
      ...reintersectApiErrorFields("The install was revoked.", ["installId"]),
      installId,
    });
  }

  yield* Effect.annotateCurrentSpan("app.install_id", install.id);

  const minted = yield* issuer.issueInstallToken({
    installId: install.id,
    appId: client.appId,
    workspaceId: install.organizationId,
    scopes: install.scopes,
  });

  return { token: minted.token, expires_at: minted.expiresAt };
});
