import type { HttpApiSecurity } from "@effect/platform";
import {
  ReintersectAppClientMiddleware,
  ReintersectAppOAuthInvalidClientError,
} from "@reintersect/api/apps";
import { ReintersectApiServiceUnavailableError } from "@reintersect/api/errors";
import { PrismaService } from "@reintersect/database";
import { appClientSecretMatches } from "@reintersect/effect/services";
import { Effect, Layer, Option, type Redacted } from "effect";
import { reintersectApiErrorFields } from "#public/errors";

interface AuthenticateAppClientOptions {
  readonly db: PrismaService;
  readonly clientId: string;
  readonly clientSecret: Redacted.Redacted<string>;
}

export const appAuthenticationUnavailable = () =>
  new ReintersectApiServiceUnavailableError(
    reintersectApiErrorFields("App authentication is temporarily unavailable."),
  );

const invalidClient = () =>
  new ReintersectAppOAuthInvalidClientError({
    ...reintersectApiErrorFields("The client credentials are invalid."),
    error: "invalid_client",
    error_description: "The client credentials are invalid.",
  });

export const authenticateAppClient = Effect.fn("apps.oauth.authenticateClient")(function* ({
  db,
  clientId,
  clientSecret,
}: AuthenticateAppClientOptions) {
  const app = yield* db.app
    .findUnique({
      where: { clientId },
      select: {
        id: true,
        clientId: true,
        archivedAt: true,
        secret: { select: { clientSecretHash: true } },
      },
    })
    .pipe(Effect.mapError(appAuthenticationUnavailable));

  const verified = Option.fromNullable(app).pipe(
    Option.filter(({ archivedAt }) => archivedAt === null),
    Option.filter(
      ({ secret }) =>
        secret !== null &&
        appClientSecretMatches({ secret: clientSecret, hash: secret.clientSecretHash }),
    ),
  );

  if (Option.isNone(verified)) return yield* invalidClient();

  yield* Effect.annotateCurrentSpan("app.id", verified.value.id);

  return { appId: verified.value.id, clientId: verified.value.clientId };
});

export const ReintersectAppClientMiddlewareLive = Layer.effect(
  ReintersectAppClientMiddleware,
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return {
      basic: Effect.fn("apps.oauth.clientMiddleware")(
        ({ username, password }: HttpApiSecurity.Credentials) =>
          authenticateAppClient({ db, clientId: username, clientSecret: password }),
      ),
    };
  }),
);
