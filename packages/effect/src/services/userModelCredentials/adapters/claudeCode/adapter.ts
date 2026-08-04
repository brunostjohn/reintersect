import type { PKCE } from "#schema/pkce";
import type { UserModelCredentialsAdapter } from "#services/userModelCredentials/adapters/adapterInterface";
import type { SpecificsWithoutDBAKeys } from "#types/modelAuth";
import { randomBytes } from "node:crypto";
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
import { ClaudeCodeParamsSchema, ClaudeCodeTokenResponseSchema } from "#schema/claudeCode";
import {
  AUTH_URL,
  CLIENT_ID,
  REDIRECT_URI,
  REFRESH_MARGIN_MS,
  SCOPE,
  TOKEN_URL,
} from "#services/userModelCredentials/adapters/claudeCode/constants";
import {
  validateCallbackResponse,
  wrapRequestEffectErrors,
} from "#services/userModelCredentials/adapters/utils";

export const ClaudeCodeAdapter = {
  buildAuthorizeUrl: Effect.fn("ClaudeCodeAdapter.buildAuthorizeUrl")(function* (
    pkce: PKCE,
    state: string,
  ) {
    const scopeEncoded = SCOPE.split(" ")
      .map((s) => encodeURIComponent(s).replace(/%3A/gi, ":"))
      .join("+");

    const params = UrlParams.fromInput({
      code: "true",
      client_id: CLIENT_ID,
      response_type: "code",
      redirect_uri: REDIRECT_URI,
      code_challenge: pkce.challenge,
      code_challenge_method: "S256",
      state,
      scope: scopeEncoded,
    });

    return yield* UrlParams.makeUrl(`${AUTH_URL}`, params, Option.none()).pipe(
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
  completeCallback: Effect.fn("ClaudeCodeAdapter.completeCallback")(function* (
    callbackUrl: URL,
    pkce: PKCE,
    storedState: string,
  ) {
    const client = yield* HttpClient.HttpClient;

    const { code, state } = yield* pipe(
      callbackUrl,
      Url.urlParams,
      UrlParams.schemaStruct(ClaudeCodeParamsSchema),
      Effect.mapError(
        (e) =>
          new UserModelCredentialsAdapterError({
            cause: new UserModelCredentialsAdapterFailedToParseCallbackUrlCause({
              originalError: Option.some(e),
            }),
          }),
      ),
    );

    yield* validateCallbackResponse({ state, storedState, code });

    const request = yield* HttpClientRequest.post(TOKEN_URL).pipe(
      HttpClientRequest.setHeaders({
        "Content-Type": "application/json",
      }),
      HttpClientRequest.bodyJson({
        code,
        grant_type: "authorization_code",
        client_id: CLIENT_ID,
        redirect_uri: REDIRECT_URI,
        code_verifier: pkce.verifier,
        state: storedState,
      }),
      wrapRequestEffectErrors,
    );

    const {
      accessToken,
      refreshToken,
      expiresIn,
      account: { emailAddress, uuid } = {},
    } = yield* client
      .execute(request)
      .pipe(
        Effect.andThen(HttpClientResponse.schemaBodyJson(ClaudeCodeTokenResponseSchema)),
        wrapRequestEffectErrors,
      );

    const expiresAt = new Date(Date.now() + expiresIn * 1000);

    const deviceId = randomBytes(32).toString("hex");

    return {
      accessToken,
      refreshToken,
      expiresAt,
      email: emailAddress ?? null,
      accountId: uuid ?? null,
      deviceId,
    };
  }),
  refreshTokenIfExpired: Effect.fn("ClaudeCodeAdapter.refreshTokenIfExpired")(function* ({
    accessToken,
    refreshToken,
    expiresAt,
    ...rest
  }: SpecificsWithoutDBAKeys<"AnthropicClaudeCode">) {
    const client = yield* HttpClient.HttpClient;

    if (expiresAt && new Date(expiresAt).getTime() > Date.now() + REFRESH_MARGIN_MS)
      return { refreshed: false, specifics: { ...rest, accessToken, refreshToken, expiresAt } };

    const request = yield* HttpClientRequest.post(TOKEN_URL).pipe(
      HttpClientRequest.setHeaders({
        "Content-Type": "application/json",
      }),
      HttpClientRequest.bodyJson({
        client_id: CLIENT_ID,
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
      wrapRequestEffectErrors,
    );

    const {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      expiresIn: newExpiresIn,
    } = yield* client
      .execute(request)
      .pipe(
        Effect.andThen(HttpClientResponse.schemaBodyJson(ClaudeCodeTokenResponseSchema)),
        wrapRequestEffectErrors,
      );

    const newExpiresAt = new Date(Date.now() + newExpiresIn * 1000);

    return {
      refreshed: true,
      specifics: {
        ...rest,
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
        expiresAt: newExpiresAt,
      },
    };
  }),
} satisfies UserModelCredentialsAdapter<"AnthropicClaudeCode">;
