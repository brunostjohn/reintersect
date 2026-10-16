import type { HttpClient } from "@effect/platform";
import type { ReintersectRenderFamily } from "@reintersect/jsx/internal";
import type {
  ReintersectAppEffectClientOptions,
  ReintersectAppInstallAuth,
  SecretInput,
} from "./types";
import { Effect, Either, Option, Redacted } from "effect";
import { ReintersectAppConfigurationError } from "#app/errors";
import {
  apiBaseUrl,
  installAuthSource,
  installSessions,
  missingCredentials,
} from "#app/installSession";
import { makeInstallTokens } from "#app/installTokens";
import { ReintersectSdkInvalidConfigurationError, reintersectSdkErrorFields } from "#errors";
import { sessionAuthorization, sessionRejected, tokenAuthorization } from "./auth";

export interface ResolveAppClientOptions {
  readonly options: ReintersectAppEffectClientOptions;
  readonly family: ReintersectRenderFamily;
  readonly http: Effect.Effect<HttpClient.HttpClient>;
}

const secretOf = (value: SecretInput) =>
  Redacted.isRedacted(value) ? value : Redacted.make(value);

const parseBaseUrl = (value: string | URL) =>
  Either.try({
    try: () => new URL(value).toString().replace(/\/+$/u, ""),
    catch: () =>
      new ReintersectSdkInvalidConfigurationError({
        ...reintersectSdkErrorFields("The base URL is invalid.", ["baseUrl"]),
        field: "baseUrl",
        value: `${value}`,
      }),
  });

const installSessionOf = Effect.fn("ReintersectAppClient.installSession")(function* (
  options: ReintersectAppInstallAuth,
  baseUrl: string,
) {
  const source = yield* installAuthSource(
    Option.map(Option.fromNullable(options.clientCredentials), ({ clientId, clientSecret }) => ({
      clientId,
      clientSecret: secretOf(clientSecret),
    })),
  );

  if (source._tag === "Missing") return yield* missingCredentials();

  const tokens = yield* makeInstallTokens;

  return installSessions({ source, tokens, baseUrl })(options.installId);
});

const tokenAuthorizationOf = (token: SecretInput) => {
  const secret = secretOf(token);

  return Redacted.value(secret).trim().length > 0
    ? Effect.succeed({ authorize: tokenAuthorization(secret), rejected: () => Effect.void })
    : Effect.fail(
        new ReintersectAppConfigurationError({
          message: "Pass a non-empty token.",
          variable: "token",
        }),
      );
};

export const resolveAppClientContext = Effect.fn("ReintersectAppClient.resolve")(function* ({
  options,
  family,
  http,
}: ResolveAppClientOptions) {
  const baseUrl = yield* Option.match(Option.fromNullable(options.baseUrl), {
    onNone: () => apiBaseUrl,
    onSome: parseBaseUrl,
  });
  const auth = yield* "token" in options
    ? tokenAuthorizationOf(options.token)
    : Effect.map(installSessionOf(options, baseUrl), (session) => ({
        authorize: sessionAuthorization(session),
        rejected: sessionRejected(session),
      }));

  return { baseUrl, family, http, ...auth };
});
