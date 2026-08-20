import type {
  BuildAuthorizeUrlOptions,
  CompleteCallbackOptions,
  IntegrationAdapter,
} from "#services/integrations/adapters/adapterInterface";
import type { IntegrationSpecificsWithoutDBKeys } from "#types/integrations";
import { HttpClient, HttpClientRequest, HttpClientResponse, UrlParams } from "@effect/platform";
import { Clock, Effect, Option } from "effect";
import { IntegrationAdapterError, IntegrationFailedToBuildAuthorizeUrlCause } from "#errors/index";
import {
  GithubTokenResponseSchema,
  GithubViewerSchema,
  isOAuthErrorResponse,
} from "#schema/integrations";
import {
  GITHUB_API_BASE,
  GITHUB_AUTHORIZE_URL,
  GITHUB_CLIENT_ID_KEY,
  GITHUB_CLIENT_SECRET_KEY,
  GITHUB_COMPOSIO_TOOLKIT_SLUG,
  GITHUB_REFRESH_MARGIN_MS,
  GITHUB_TOKEN_URL,
} from "#services/integrations/adapters/github/constants";
import {
  expiryFromSeconds,
  readOAuthClient,
  rejectedGrant,
  validateGrant,
  wrapRequestEffectErrors,
} from "#services/integrations/adapters/utils";

type GithubSpecifics = IntegrationSpecificsWithoutDBKeys<"Github">;

const requestToken = Effect.fn("GithubAdapter.requestToken")(function* (
  body: Record<string, string>,
) {
  const client = yield* HttpClient.HttpClient;

  const request = HttpClientRequest.post(GITHUB_TOKEN_URL).pipe(
    HttpClientRequest.setHeaders({ Accept: "application/json" }),
    HttpClientRequest.bodyUrlParams(body),
  );

  const response = yield* client
    .execute(request)
    .pipe(
      Effect.andThen(HttpClientResponse.schemaBodyJson(GithubTokenResponseSchema)),
      wrapRequestEffectErrors,
    );

  if (isOAuthErrorResponse(response)) {
    return yield* rejectedGrant(response.error_description ?? response.error);
  }

  return response;
});

const needsRefresh = Effect.fn("GithubAdapter.needsRefresh")(function* (
  specifics: GithubSpecifics,
) {
  if (specifics.refreshToken.length === 0) return false;

  const now = yield* Clock.currentTimeMillis;

  return (
    specifics.expiresAt === null ||
    new Date(specifics.expiresAt).getTime() <= now + GITHUB_REFRESH_MARGIN_MS
  );
});

export const GithubAdapter = {
  composioToolkitSlug: GITHUB_COMPOSIO_TOOLKIT_SLUG,
  needsRefresh,

  buildAuthorizeUrl: Effect.fn("GithubAdapter.buildAuthorizeUrl")(function* ({
    pkce,
    state,
    redirectUri,
  }: BuildAuthorizeUrlOptions) {
    const { clientId } = yield* readOAuthClient(GITHUB_CLIENT_ID_KEY, GITHUB_CLIENT_SECRET_KEY);

    const params = UrlParams.fromInput({
      client_id: clientId,
      redirect_uri: redirectUri,
      state,
      code_challenge: pkce.challenge,
      code_challenge_method: "S256",
    });

    return yield* UrlParams.makeUrl(GITHUB_AUTHORIZE_URL, params, Option.none()).pipe(
      Effect.mapError(
        (e) =>
          new IntegrationAdapterError({
            cause: new IntegrationFailedToBuildAuthorizeUrlCause({ originalError: Option.some(e) }),
          }),
      ),
    );
  }),

  completeCallback: Effect.fn("GithubAdapter.completeCallback")(function* ({
    grant,
    verifier,
    storedState,
    redirectUri,
  }: CompleteCallbackOptions) {
    const { clientId, clientSecret } = yield* readOAuthClient(
      GITHUB_CLIENT_ID_KEY,
      GITHUB_CLIENT_SECRET_KEY,
    );

    const code = yield* validateGrant({ grant, storedState });
    const now = yield* Clock.currentTimeMillis;

    const token = yield* requestToken({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri,
    });

    return {
      accessToken: token.accessToken,
      refreshToken: token.refreshToken ?? "",
      expiresAt: expiryFromSeconds(token.expiresIn, now),
      refreshTokenExpiresAt: expiryFromSeconds(token.refreshTokenExpiresIn, now),
      accountId: null,
      login: null,
      tokenType: token.tokenType ?? "bearer",
      revokedAt: null,
    } satisfies GithubSpecifics;
  }),

  refreshTokenIfExpired: Effect.fn("GithubAdapter.refreshTokenIfExpired")(function* (
    specifics: GithubSpecifics,
  ) {
    const shouldRefresh = yield* needsRefresh(specifics);

    if (!shouldRefresh) return { refreshed: false, specifics };

    const now = yield* Clock.currentTimeMillis;

    const { clientId, clientSecret } = yield* readOAuthClient(
      GITHUB_CLIENT_ID_KEY,
      GITHUB_CLIENT_SECRET_KEY,
    );

    const token = yield* requestToken({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: specifics.refreshToken,
    });

    return {
      refreshed: true,
      specifics: {
        ...specifics,
        accessToken: token.accessToken,
        refreshToken: token.refreshToken ?? specifics.refreshToken,
        expiresAt: expiryFromSeconds(token.expiresIn, now),
        refreshTokenExpiresAt: expiryFromSeconds(token.refreshTokenExpiresIn, now),
        tokenType: token.tokenType ?? specifics.tokenType,
      },
    };
  }),

  readAccountIdentity: Effect.fn("GithubAdapter.readAccountIdentity")(function* (
    specifics: GithubSpecifics,
  ) {
    const client = yield* HttpClient.HttpClient;

    const request = HttpClientRequest.get(`${GITHUB_API_BASE}/user`).pipe(
      HttpClientRequest.setHeaders({
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${specifics.accessToken}`,
        "X-GitHub-Api-Version": "2022-11-28",
      }),
    );

    const viewer = yield* client
      .execute(request)
      .pipe(
        Effect.andThen(HttpClientResponse.schemaBodyJson(GithubViewerSchema)),
        wrapRequestEffectErrors,
      );

    return { accountExternalId: String(viewer.id), accountLabel: viewer.login };
  }),
} satisfies IntegrationAdapter<"Github">;
