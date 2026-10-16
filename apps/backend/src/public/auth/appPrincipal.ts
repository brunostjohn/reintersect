import type { AppInstallTokenSubject, AppTokenInvalidError } from "@reintersect/effect/services";
import {
  ReintersectAppBlockMiddleware,
  ReintersectAppInstallMiddleware,
  ReintersectAppInstallRevokedError,
  ReintersectAppInteractionExpiredError,
  ReintersectAppScopeSchema,
  ReintersectAppTokenInvalidError,
  ReintersectAppTokenMissingError,
} from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import {
  APP_INTERACTION_TOKEN_PREFIX,
  AppTokenIssuer,
  isLiveAppInstall,
} from "@reintersect/effect/services";
import { Array, Effect, Layer, Redacted, Schema } from "effect";
import { appAuthenticationUnavailable } from "#apps/install/client";
import { reintersectApiErrorFields } from "#public/errors";

interface AppTokenOptions {
  readonly db: PrismaService;
  readonly issuer: AppTokenIssuer;
  readonly token: Redacted.Redacted;
}

interface LoadInstallPrincipalOptions {
  readonly db: PrismaService;
  readonly subject: AppInstallTokenSubject;
}

const isKnownScope = Schema.is(ReintersectAppScopeSchema);

const tokenInvalid = (message: string) =>
  new ReintersectAppTokenInvalidError(reintersectApiErrorFields(message));

const rejectInstallToken = ({ reason }: AppTokenInvalidError) =>
  Effect.fail(
    tokenInvalid(
      reason === "Expired" ? "The install token expired." : "The install token is invalid.",
    ),
  );

const rejectInteractionToken = ({ reason }: AppTokenInvalidError) =>
  Effect.fail(
    reason === "Expired"
      ? new ReintersectAppInteractionExpiredError(
          reintersectApiErrorFields("The interaction token expired."),
        )
      : tokenInvalid("The interaction token is invalid."),
  );

const presentBearer = (token: Redacted.Redacted) => {
  const bearer = Redacted.value(token);

  return bearer.length > 0
    ? Effect.succeed(bearer)
    : Effect.fail(
        new ReintersectAppTokenMissingError(
          reintersectApiErrorFields("A bearer app token is required."),
        ),
      );
};

const loadInstallPrincipal = Effect.fn("apps.principal.loadInstall")(function* ({
  db,
  subject,
}: LoadInstallPrincipalOptions) {
  const install = yield* db.appInstall
    .findUnique({
      where: { id: subject.installId },
      select: {
        id: true,
        appId: true,
        organizationId: true,
        status: true,
        scopes: true,
        app: { select: { archivedAt: true } },
      },
    })
    .pipe(Effect.mapError(appAuthenticationUnavailable));

  if (
    install === null ||
    install.appId !== subject.appId ||
    install.organizationId !== subject.workspaceId
  ) {
    return yield* tokenInvalid("The app token is invalid.");
  }

  if (!isLiveAppInstall(install.status) || install.app.archivedAt !== null) {
    return yield* new ReintersectAppInstallRevokedError({
      ...reintersectApiErrorFields("The install was revoked."),
      installId: install.id,
    });
  }

  yield* Effect.annotateCurrentSpan("app.install_id", install.id);

  return {
    installId: install.id,
    appId: install.appId,
    workspaceId: install.organizationId,
    scopes: Array.filter(Array.intersection(install.scopes, subject.scopes), isKnownScope),
  };
});

export const authenticateAppInstallToken = Effect.fn("apps.principal.installToken")(function* ({
  db,
  issuer,
  token,
}: AppTokenOptions) {
  const bearer = yield* presentBearer(token);
  const subject = yield* issuer
    .verifyInstallToken(bearer)
    .pipe(Effect.catchTag("AppTokenInvalidError", rejectInstallToken));
  const principal = yield* loadInstallPrincipal({ db, subject });

  return { kind: "install" as const, ...principal };
});

export const authenticateAppBlockToken = Effect.fn("apps.principal.blockToken")(function* ({
  db,
  issuer,
  token,
}: AppTokenOptions) {
  const bearer = yield* presentBearer(token);

  if (!bearer.startsWith(APP_INTERACTION_TOKEN_PREFIX)) {
    return yield* authenticateAppInstallToken({ db, issuer, token });
  }

  const subject = yield* issuer
    .verifyInteractionToken(bearer)
    .pipe(Effect.catchTag("AppTokenInvalidError", rejectInteractionToken));
  const principal = yield* loadInstallPrincipal({ db, subject });

  return {
    kind: "interaction" as const,
    ...principal,
    blockId: subject.blockId,
  };
});

export const ReintersectAppInstallMiddlewareLive = Layer.effect(
  ReintersectAppInstallMiddleware,
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const issuer = yield* AppTokenIssuer;

    return {
      bearer: (token: Redacted.Redacted) => authenticateAppInstallToken({ db, issuer, token }),
    };
  }),
);

export const ReintersectAppBlockMiddlewareLive = Layer.effect(
  ReintersectAppBlockMiddleware,
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const issuer = yield* AppTokenIssuer;

    return {
      bearer: (token: Redacted.Redacted) => authenticateAppBlockToken({ db, issuer, token }),
    };
  }),
);
