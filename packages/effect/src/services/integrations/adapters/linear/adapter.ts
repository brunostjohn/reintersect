import type {
  BuildAuthorizeUrlOptions,
  CompleteCallbackOptions,
  IntegrationAdapter,
} from "#services/integrations/adapters/adapterInterface";
import type { IntegrationSpecificsWithoutDBKeys } from "#types/integrations";
import { HttpClient, HttpClientRequest, HttpClientResponse, UrlParams } from "@effect/platform";
import { Array, Clock, Effect, Option, pipe } from "effect";
import { IntegrationAdapterError, IntegrationFailedToBuildAuthorizeUrlCause } from "#errors/index";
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
  LINEAR_REFRESH_MARGIN_MS,
  LINEAR_SCOPES,
  LINEAR_TOKEN_URL,
  LINEAR_VIEWER_QUERY,
} from "#services/integrations/adapters/linear/constants";
import {
  expiryFromSeconds,
  readOAuthClient,
  rejectedGrant,
  validateGrant,
  wrapRequestEffectErrors,
} from "#services/integrations/adapters/utils";

type LinearSpecifics = IntegrationSpecificsWithoutDBKeys<"Linear">;

const normaliseScope = (scope: string | ReadonlyArray<string> | undefined) =>
  pipe(
    Option.fromNullable(scope),
    Option.map((value) => (typeof value === "string" ? value : Array.join(value, ","))),
    Option.getOrNull,
  );

const requestToken = Effect.fn("LinearAdapter.requestToken")(function* (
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

const needsRefresh = Effect.fn("LinearAdapter.needsRefresh")(function* (
  specifics: LinearSpecifics,
) {
  if (specifics.refreshToken.length === 0) return false;

  const now = yield* Clock.currentTimeMillis;

  return (
    specifics.expiresAt === null ||
    new Date(specifics.expiresAt).getTime() <= now + LINEAR_REFRESH_MARGIN_MS
  );
});

export const LinearAdapter = {
  composioToolkitSlug: LINEAR_COMPOSIO_TOOLKIT_SLUG,
  needsRefresh,

  buildAuthorizeUrl: Effect.fn("LinearAdapter.buildAuthorizeUrl")(function* ({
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
      Effect.mapError(
        (e) =>
          new IntegrationAdapterError({
            cause: new IntegrationFailedToBuildAuthorizeUrlCause({ originalError: Option.some(e) }),
          }),
      ),
    );
  }),

  completeCallback: Effect.fn("LinearAdapter.completeCallback")(function* ({
    grant,
    storedState,
    redirectUri,
  }: CompleteCallbackOptions) {
    const { clientId, clientSecret } = yield* readOAuthClient(
      LINEAR_CLIENT_ID_KEY,
      LINEAR_CLIENT_SECRET_KEY,
    );

    const code = yield* validateGrant({ grant, storedState });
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
      accountId: null,
      email: null,
      scope: normaliseScope(token.scope),
      tokenType: token.tokenType ?? "Bearer",
      revokedAt: null,
    } satisfies LinearSpecifics;
  }),

  refreshTokenIfExpired: Effect.fn("LinearAdapter.refreshTokenIfExpired")(function* (
    specifics: LinearSpecifics,
  ) {
    const shouldRefresh = yield* needsRefresh(specifics);

    if (!shouldRefresh) return { refreshed: false, specifics };

    const now = yield* Clock.currentTimeMillis;

    const { clientId, clientSecret } = yield* readOAuthClient(
      LINEAR_CLIENT_ID_KEY,
      LINEAR_CLIENT_SECRET_KEY,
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
        scope: normaliseScope(token.scope) ?? specifics.scope,
        tokenType: token.tokenType ?? specifics.tokenType,
      },
    };
  }),

  readAccountIdentity: Effect.fn("LinearAdapter.readAccountIdentity")(function* (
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
} satisfies IntegrationAdapter<"Linear">;
