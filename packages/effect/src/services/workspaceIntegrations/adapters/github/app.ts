import { Buffer } from "node:buffer";
import { createSign } from "node:crypto";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { Array, Clock, Config, Duration, Effect, Option, pipe, Redacted } from "effect";
import { GithubAppInstallationSchema, GithubInstallationTokenSchema } from "#schema/integrations";
import {
  GITHUB_API_BASE,
  GITHUB_APP_SLUG_KEY,
  GITHUB_APPS_BASE,
} from "#services/integrations/adapters/github/constants";
import { wrapConfigErrors, wrapRequestEffectErrors } from "#services/integrations/adapters/utils";
import { misconfigured } from "#services/integrations/failures";
import {
  GITHUB_APP_ID_KEY,
  GITHUB_APP_JWT_BACKDATE,
  GITHUB_APP_JWT_TTL,
  GITHUB_APP_PRIVATE_KEY_KEY,
} from "#services/workspaceIntegrations/adapters/github/constants";
import { base64UrlEncode } from "#utils/pkce";

const decodePrivateKey = (raw: string) =>
  raw.includes("BEGIN") ? raw : Buffer.from(raw, "base64").toString("utf8");

const base64UrlJson = (value: Record<string, string | number>) =>
  base64UrlEncode(new TextEncoder().encode(JSON.stringify(value)).buffer);

export interface SignGithubAppJwtOptions {
  readonly appId: string;
  readonly privateKey: Redacted.Redacted<string>;
}

export const signGithubAppJwt = Effect.fn("workspaceIntegrations.githubApp.signJwt")(function* ({
  appId,
  privateKey,
}: SignGithubAppJwtOptions) {
  const now = yield* Clock.currentTimeMillis;
  const nowSeconds = Math.floor(now / 1000);

  const header = base64UrlJson({ alg: "RS256", typ: "JWT" });
  const payload = base64UrlJson({
    iat: nowSeconds - Duration.toSeconds(GITHUB_APP_JWT_BACKDATE),
    exp: nowSeconds + Duration.toSeconds(GITHUB_APP_JWT_TTL),
    iss: appId,
  });

  return yield* Effect.try({
    try: () =>
      `${header}.${payload}.${createSign("RSA-SHA256")
        .update(`${header}.${payload}`)
        .sign(decodePrivateKey(Redacted.value(privateKey)))
        .toString("base64url")}`,
    catch: misconfigured,
  });
});

export const githubAppJwt = Effect.gen(function* () {
  const options = yield* Effect.all({
    appId: Config.string(GITHUB_APP_ID_KEY),
    privateKey: Config.redacted(GITHUB_APP_PRIVATE_KEY_KEY),
  }).pipe(wrapConfigErrors);

  return yield* signGithubAppJwt(options);
});

export const githubAppInstallationsUrl = Config.string(GITHUB_APP_SLUG_KEY).pipe(
  Config.map((slug) => `${GITHUB_APPS_BASE}/${slug}/installations/new`),
);

const appRequestHeaders = (jwt: string) => ({
  Accept: "application/vnd.github+json",
  Authorization: `Bearer ${jwt}`,
  "X-GitHub-Api-Version": "2022-11-28",
});

export const getAppInstallation = Effect.fn("workspaceIntegrations.githubApp.getInstallation")(
  function* (installationId: string) {
    const client = yield* HttpClient.HttpClient;

    const jwt = yield* githubAppJwt;

    const request = HttpClientRequest.get(
      `${GITHUB_API_BASE}/app/installations/${installationId}`,
    ).pipe(HttpClientRequest.setHeaders(appRequestHeaders(jwt)));

    return yield* client
      .execute(request)
      .pipe(
        Effect.andThen(HttpClientResponse.schemaBodyJson(GithubAppInstallationSchema)),
        wrapRequestEffectErrors,
      );
  },
);

export type GithubInstallationPermission = "read" | "write";

export interface MintInstallationTokenOptions {
  readonly permissions?: Readonly<Record<string, GithubInstallationPermission>>;
  readonly repositoryIds?: ReadonlyArray<number>;
}

const accessTokenRequestBody = (
  options: MintInstallationTokenOptions,
): Record<string, unknown> => ({
  ...Option.match(Option.fromNullable(options.permissions), {
    onNone: () => ({}),
    onSome: (permissions) => ({ permissions }),
  }),
  ...pipe(
    Option.fromNullable(options.repositoryIds),
    Option.filter(Array.isNonEmptyReadonlyArray),
    Option.match({
      onNone: () => ({}),
      onSome: (repositoryIds) => ({ repository_ids: repositoryIds }),
    }),
  ),
});

export const mintInstallationToken = Effect.fn(
  "workspaceIntegrations.githubApp.mintInstallationToken",
)(function* (installationId: string, options: MintInstallationTokenOptions = {}) {
  const client = yield* HttpClient.HttpClient;

  const jwt = yield* githubAppJwt;

  const authorized = pipe(
    HttpClientRequest.post(`${GITHUB_API_BASE}/app/installations/${installationId}/access_tokens`),
    HttpClientRequest.setHeaders(appRequestHeaders(jwt)),
  );
  const body = accessTokenRequestBody(options);
  const request = Option.match(
    Option.liftPredicate(body, (fields) => Object.keys(fields).length > 0),
    {
      onNone: () => authorized,
      onSome: (fields) => pipe(authorized, HttpClientRequest.bodyUnsafeJson(fields)),
    },
  );

  const minted = yield* client
    .execute(request)
    .pipe(
      Effect.andThen(HttpClientResponse.filterStatusOk),
      Effect.andThen(HttpClientResponse.schemaBodyJson(GithubInstallationTokenSchema)),
      wrapRequestEffectErrors,
    );

  return { accessToken: minted.token, expiresAt: new Date(minted.expires_at) };
});
