import type { PKCE } from "#schema/pkce";
import type { UserModelCredentialsAdapter } from "#services/userModelCredentials/adapters/adapterInterface";
import type { SpecificsWithoutDBAKeys } from "#types/modelAuth";
import {
  HttpClient,
  HttpClientRequest,
  HttpClientResponse,
  Url,
  UrlParams,
} from "@effect/platform";
import { Effect, Option, pipe } from "effect";
import {
  UserModelCredentialsAdapterError,
  UserModelCredentialsAdapterFailedToBuildAuthorizeUrlCause,
  UserModelCredentialsAdapterFailedToParseCallbackUrlCause,
} from "#errors/index";
import { OpenAIParamsSchema, OpenAITokenResponseSchema } from "#schema/codex";
import {
  CLIENT_ID,
  ISSUER,
  REDIRECT_URI,
  REFRESH_MARGIN_MS,
} from "#services/userModelCredentials/adapters/codex/constants";
import {
  validateCallbackResponse,
  wrapRequestEffectErrors,
} from "#services/userModelCredentials/adapters/utils";

export const CodexAdapter = {
  buildAuthorizeUrl: Effect.fn("CodexAdapter.buildAuthorizeUrl")(function* (
    pkce: PKCE,
    state: string,
  ) {
    const params = UrlParams.fromInput({
      response_type: "code",
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      scope: "openid profile email offline_access",
      code_challenge: pkce.challenge,
      code_challenge_method: "S256",
      id_token_add_organizations: "true",
      codex_cli_simplified_flow: "true",
      state,
      originator: "reintersect",
    });

    return yield* UrlParams.makeUrl(`${ISSUER}/oauth/authorize`, params, Option.none()).pipe(
      Effect.mapError(
        (e) =>
          new UserModelCredentialsAdapterError({
            cause: new UserModelCredentialsAdapterFailedToBuildAuthorizeUrlCause({
              originalError: Option.some(e),
            }),
          }),
      ),
    );
  }),
  completeCallback: Effect.fn("CodexAdapter.completeCallback")(function* (
    callbackUrl: URL,
    pkce: PKCE,
    storedState: string,
  ) {
    const client = yield* HttpClient.HttpClient;

    const {
      code,
      state,
      error,
      errorDescription: _,
    } = yield* pipe(
      callbackUrl,
      Url.urlParams,
      UrlParams.schemaStruct(OpenAIParamsSchema),
      Effect.mapError(
        (e) =>
          new UserModelCredentialsAdapterError({
            cause: new UserModelCredentialsAdapterFailedToParseCallbackUrlCause({
              originalError: Option.some(e),
            }),
          }),
      ),
    );

    yield* validateCallbackResponse({ state, storedState, code, error });

    const request = HttpClientRequest.post(`${ISSUER}/oauth/token`).pipe(
      HttpClientRequest.setHeaders({
        "Content-Type": "application/x-www-form-urlencoded",
      }),
      HttpClientRequest.bodyUrlParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: REDIRECT_URI,
        client_id: CLIENT_ID,
        code_verifier: pkce.verifier,
      }),
    );

    const { accessToken, refreshToken, expiresAt, idToken } = yield* client
      .execute(request)
      .pipe(
        Effect.andThen(HttpClientResponse.schemaBodyJson(OpenAITokenResponseSchema)),
        wrapRequestEffectErrors,
      );

    return {
      accessToken,
      refreshToken,
      idToken,
      expiresAt: expiresAt ? new Date(Date.now() + (expiresAt ?? 3600) * 1000) : null,
      email: null,
      scope: null,
      tokenType: null,
      accountId: null,
    };
  }),
  refreshTokenIfExpired: Effect.fn("CodexAdapter.refreshTokenIfExpired")(function* ({
    accessToken,
    refreshToken,
    expiresAt,
    ...rest
  }: SpecificsWithoutDBAKeys<"OpenAICodex">) {
    const client = yield* HttpClient.HttpClient;

    if (expiresAt && new Date(expiresAt).getTime() > Date.now() + REFRESH_MARGIN_MS)
      return { refreshed: false, specifics: { ...rest, accessToken, refreshToken, expiresAt } };

    const request = HttpClientRequest.post(`${ISSUER}/oauth/token`).pipe(
      HttpClientRequest.setHeaders({
        "Content-Type": "application/x-www-form-urlencoded",
      }),
      HttpClientRequest.bodyUrlParams({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: CLIENT_ID,
      }),
    );

    const {
      accessToken: newAccessToken,
      idToken: newIdToken,
      refreshToken: newRefreshToken,
      expiresAt: newExpiresIn,
    } = yield* client
      .execute(request)
      .pipe(
        Effect.andThen(HttpClientResponse.schemaBodyJson(OpenAITokenResponseSchema)),
        wrapRequestEffectErrors,
      );

    return {
      refreshed: true,
      specifics: {
        ...rest,
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
        idToken: newIdToken,
        expiresAt: newExpiresIn ? new Date(Date.now() + newExpiresIn * 1000) : null,
      },
    };
  }),
} satisfies UserModelCredentialsAdapter<"OpenAICodex">;
