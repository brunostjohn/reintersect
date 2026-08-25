import type {
  BuildAuthorizeUrlOptions,
  CompleteCallbackOptions,
  IntegrationAdapter,
} from "#services/integrations/adapters/adapterInterface";
import type { IntegrationSpecificsWithoutDBKeys } from "#types/integrations";
import { HttpClient, HttpClientRequest, HttpClientResponse, UrlParams } from "@effect/platform";
import { Array, Clock, type Duration, Effect, Option, pipe } from "effect";
import {
  isOAuthErrorResponse,
  LinearTokenResponseSchema,
  LinearViewerSchema,
} from "#schema/integrations";
import {
  LINEAR_AUTHORIZE_URL,
  LINEAR_CLIENT_ID_KEY,
  LINEAR_CLIENT_SECRET_KEY,
  LINEAR_COMPOSIO_TOOLKIT_SLUG,
  LINEAR_GRAPHQL_URL,
  LINEAR_REFRESH_MARGIN,
  LINEAR_SCOPES,
  LINEAR_TOKEN_URL,
  LINEAR_VIEWER_QUERY,
} from "#services/integrations/adapters/linear/constants";
import {
  expiryFromSeconds,
  isRefreshDue,
  readOAuthClient,
  rejectedGrant,
  validateGrant,
  wrapRequestEffectErrors,
} from "#services/integrations/adapters/utils";
import { authorizeUrlFailure } from "#services/integrations/failures";

type LinearSpecifics = IntegrationSpecificsWithoutDBKeys<"Linear">;

export interface LinearTokenState {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly expiresAt: Date | null;
  readonly scope: string | null;
  readonly tokenType: string | null;
}

const normaliseScope = (scope: string | ReadonlyArray<string> | undefined) =>
  pipe(
    Option.fromNullable(scope),
    Option.map((value) => (typeof value === "string" ? value : Array.join(value, ","))),
    Option.getOrNull,
  );

const requestToken = Effect.fn("integrations.linear.requestToken")(function* (
  body: Record<string, string>,
) {
  const client = yield* HttpClient.HttpClient;

  const request = HttpClientRequest.post(LINEAR_TOKEN_URL).pipe(
    HttpClientRequest.setHeaders({ Accept: "application/json" }),
    HttpClientRequest.bodyUrlParams(body),
  );

  const response = yield* client
    .execute(request)
    .pipe(
      Effect.andThen(HttpClientResponse.schemaBodyJson(LinearTokenResponseSchema)),
      wrapRequestEffectErrors,
    );

  if (isOAuthErrorResponse(response)) {
    return yield* rejectedGrant(response.error_description ?? response.error);
  }

  return response;
});

export const linearTokenNeedsRefresh = (specifics: LinearTokenState, horizon?: Duration.Duration) =>
  isRefreshDue({
    expiresAt: specifics.expiresAt,
    refreshToken: specifics.refreshToken,
    margin: LINEAR_REFRESH_MARGIN,
    horizon,
  });

export interface ExchangeLinearCodeOptions {
  readonly code: string;
  readonly redirectUri: string;
}

export const exchangeLinearCode = Effect.fn("integrations.linear.exchangeCode")(function* ({
  code,
  redirectUri,
}: ExchangeLinearCodeOptions) {
  const { clientId, clientSecret } = yield* readOAuthClient(
    LINEAR_CLIENT_ID_KEY,
    LINEAR_CLIENT_SECRET_KEY,
  );

  const now = yield* Clock.currentTimeMillis;

  const token = yield* requestToken({
    client_id: clientId,
    client_secret: clientSecret,
    code,
    grant_type: "authorization_code",
    redirect_uri: redirectUri,
  });

  return {
    accessToken: token.accessToken,
    refreshToken: token.refreshToken ?? "",
    expiresAt: expiryFromSeconds(token.expiresIn, now),
    scope: normaliseScope(token.scope),
    tokenType: token.tokenType ?? "Bearer",
  } satisfies LinearTokenState;
});

export const refreshLinearToken = Effect.fn("integrations.linear.refreshToken")(function* (
  current: LinearTokenState,
) {
  const { clientId, clientSecret } = yield* readOAuthClient(
    LINEAR_CLIENT_ID_KEY,
    LINEAR_CLIENT_SECRET_KEY,
  );

  const now = yield* Clock.currentTimeMillis;

  const token = yield* requestToken({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "refresh_token",
    refresh_token: current.refreshToken,
  });

  return {
    accessToken: token.accessToken,
    refreshToken: token.refreshToken ?? current.refreshToken,
    expiresAt: expiryFromSeconds(token.expiresIn, now),
    scope: normaliseScope(token.scope) ?? current.scope,
    tokenType: token.tokenType ?? current.tokenType,
  } satisfies LinearTokenState;
});

export const LinearAdapter = {
  composioToolkitSlug: LINEAR_COMPOSIO_TOOLKIT_SLUG,

  needsRefresh: (specifics: LinearSpecifics, horizon?: Duration.Duration) =>
    linearTokenNeedsRefresh(specifics, horizon),

  buildAuthorizeUrl: Effect.fn("integrations.linear.buildAuthorizeUrl")(function* ({
    state,
    redirectUri,
  }: BuildAuthorizeUrlOptions) {
    const { clientId } = yield* readOAuthClient(LINEAR_CLIENT_ID_KEY, LINEAR_CLIENT_SECRET_KEY);

    const params = UrlParams.fromInput({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: LINEAR_SCOPES,
      state,
      actor: "user",
      prompt: "consent",
    });

    return yield* UrlParams.makeUrl(LINEAR_AUTHORIZE_URL, params, Option.none()).pipe(
      Effect.mapError(authorizeUrlFailure),
    );
  }),

  completeCallback: Effect.fn("integrations.linear.completeCallback")(function* ({
    grant,
    storedState,
    redirectUri,
  }: CompleteCallbackOptions) {
    const code = yield* validateGrant({ grant, storedState });

    const token = yield* exchangeLinearCode({ code, redirectUri });

    return { ...token, accountId: null, email: null, revokedAt: null } satisfies LinearSpecifics;
  }),

  refreshTokenIfExpired: Effect.fn("integrations.linear.refreshTokenIfExpired")(function* (
    specifics: LinearSpecifics,
    horizon?: Duration.Duration,
  ) {
    const shouldRefresh = yield* linearTokenNeedsRefresh(specifics, horizon);

    if (!shouldRefresh) return { refreshed: false, specifics };

    const fresh = yield* refreshLinearToken(specifics);

    return { refreshed: true, specifics: { ...specifics, ...fresh } };
  }),

  readAccountIdentity: Effect.fn("integrations.linear.readAccountIdentity")(function* (
    specifics: LinearSpecifics,
  ) {
    const client = yield* HttpClient.HttpClient;

    const request = HttpClientRequest.post(LINEAR_GRAPHQL_URL).pipe(
      HttpClientRequest.setHeaders({
        Authorization: `Bearer ${specifics.accessToken}`,
        "Content-Type": "application/json",
      }),
      HttpClientRequest.bodyUnsafeJson({ query: LINEAR_VIEWER_QUERY }),
    );

    const { data } = yield* client
      .execute(request)
      .pipe(
        Effect.andThen(HttpClientResponse.schemaBodyJson(LinearViewerSchema)),
        wrapRequestEffectErrors,
      );

    return {
      accountExternalId: data.viewer.id,
      accountLabel: data.viewer.email ?? data.viewer.name ?? null,
    };
  }),
} satisfies IntegrationAdapter;
