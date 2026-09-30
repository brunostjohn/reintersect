import type { AuthorizationGrant } from "#schema/authorizationGrant";
import type { PKCE } from "#schema/pkce";
import type { UserModelCredentialsAdapter } from "#services/userModelCredentials/adapters/adapterInterface";
import type { SpecificsWithoutDBAKeys } from "#types/modelAuth";
import { HttpClient, HttpClientRequest, HttpClientResponse, UrlParams } from "@effect/platform";
import { Array, Clock, Effect, Option, Order, pipe, Schema } from "effect";
import {
  UserModelCredentialsAdapterError,
  UserModelCredentialsAdapterFailedToBuildAuthorizeUrlCause,
} from "#errors/index";
import {
  CodexModelsResponseSchema,
  OpenAIRefreshResponseSchema,
  OpenAITokenResponseSchema,
} from "#schema/codex";
import { InputModality, type ModelDetails, ReasoningEffort } from "#schema/index";
import { readCodexIdentity } from "#services/userModelCredentials/adapters/codex/claims";
import {
  CLIENT_ID,
  CODEX_CLIENT_VERSION,
  CODEX_MODELS_ENDPOINT,
  DEVICE_REDIRECT_URI,
  ISSUER,
  ORIGINATOR,
  REDIRECT_URI,
  REFRESH_MARGIN_MS,
} from "#services/userModelCredentials/adapters/codex/constants";
import {
  pollUserCode,
  requestUserCode,
} from "#services/userModelCredentials/adapters/codex/deviceAuth";
import { fetchCodexIdentity } from "#services/userModelCredentials/adapters/codex/identity";
import { fetchCodexUsage } from "#services/userModelCredentials/adapters/codex/usage";
import {
  validateAuthorizationGrant,
  wrapRequestEffectErrors,
} from "#services/userModelCredentials/adapters/utils";

interface ExchangeOptions {
  readonly code: string;
  readonly codeVerifier: string;
  readonly redirectUri: string;
}

const exchangeAuthorizationCode = Effect.fn("CodexAdapter.exchangeAuthorizationCode")(function* ({
  code,
  codeVerifier,
  redirectUri,
}: ExchangeOptions) {
  const client = yield* HttpClient.HttpClient;

  const request = HttpClientRequest.post(`${ISSUER}/oauth/token`).pipe(
    HttpClientRequest.setHeaders({
      "Content-Type": "application/x-www-form-urlencoded",
    }),
    HttpClientRequest.bodyUrlParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: CLIENT_ID,
      code_verifier: codeVerifier,
    }),
  );

  const { accessToken, refreshToken, expiresAt, idToken } = yield* client
    .execute(request)
    .pipe(
      Effect.andThen(HttpClientResponse.schemaBodyJson(OpenAITokenResponseSchema)),
      wrapRequestEffectErrors,
    );

  const { email, accountId } = readCodexIdentity(idToken);

  return {
    accessToken,
    refreshToken,
    idToken,
    expiresAt: expiresAt ? new Date(Date.now() + expiresAt * 1000) : null,
    email,
    accountId,
    scope: null,
    tokenType: null,
  };
});

const needsRefresh = Effect.fn("CodexAdapter.needsRefresh")(function* (
  specifics: SpecificsWithoutDBAKeys<"OpenAICodex">,
) {
  const now = yield* Clock.currentTimeMillis;

  return (
    specifics.expiresAt === null ||
    new Date(specifics.expiresAt).getTime() <= now + REFRESH_MARGIN_MS
  );
});

export const CodexAdapter = {
  pasteCallback: "DeadLoopback",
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
      originator: ORIGINATOR,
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
    grant: AuthorizationGrant,
    verifier: string,
    storedState: string,
  ) {
    const code = yield* validateAuthorizationGrant({ grant, storedState });

    return yield* exchangeAuthorizationCode({
      code,
      codeVerifier: verifier,
      redirectUri: REDIRECT_URI,
    });
  }),
  deviceAuth: {
    requestUserCode,
    pollUserCode,
    completeAuthorization: Effect.fn("CodexAdapter.deviceAuth.completeAuthorization")(function* (
      authorizationCode: string,
      codeVerifier: string,
    ) {
      return yield* exchangeAuthorizationCode({
        code: authorizationCode,
        codeVerifier,
        redirectUri: DEVICE_REDIRECT_URI,
      });
    }),
  },
  needsRefresh,

  refreshTokenIfExpired: Effect.fn("CodexAdapter.refreshTokenIfExpired")(function* (
    specifics: SpecificsWithoutDBAKeys<"OpenAICodex">,
  ) {
    const client = yield* HttpClient.HttpClient;

    const shouldRefresh = yield* needsRefresh(specifics);

    if (!shouldRefresh) return { refreshed: false, specifics };

    const request = HttpClientRequest.post(`${ISSUER}/oauth/token`).pipe(
      HttpClientRequest.setHeaders({
        "Content-Type": "application/x-www-form-urlencoded",
      }),
      HttpClientRequest.bodyUrlParams({
        grant_type: "refresh_token",
        refresh_token: specifics.refreshToken,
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
        Effect.andThen(HttpClientResponse.schemaBodyJson(OpenAIRefreshResponseSchema)),
        wrapRequestEffectErrors,
      );

    const now = yield* Clock.currentTimeMillis;

    return {
      refreshed: true,
      specifics: {
        ...specifics,
        accessToken: newAccessToken,
        refreshToken: newRefreshToken ?? specifics.refreshToken,
        idToken: newIdToken ?? specifics.idToken,
        expiresAt: newExpiresIn ? new Date(now + newExpiresIn * 1000) : null,
      },
    };
  }),
  listModels: Effect.fn("CodexAdapter.listModels")(function* ({
    accessToken,
    accountId,
  }: SpecificsWithoutDBAKeys<"OpenAICodex">) {
    const client = yield* HttpClient.HttpClient;

    const request = HttpClientRequest.get(
      `${CODEX_MODELS_ENDPOINT}?client_version=${CODEX_CLIENT_VERSION}`,
    ).pipe(
      HttpClientRequest.setHeaders({
        Authorization: `Bearer ${accessToken}`,
        "chatgpt-account-id": accountId ?? "",
        "OpenAI-Beta": "responses=experimental",
        originator: ORIGINATOR,
        version: CODEX_CLIENT_VERSION,
        accept: "application/json",
      }),
    );

    const { models } = yield* client
      .execute(request)
      .pipe(
        Effect.andThen(HttpClientResponse.schemaBodyJson(CodexModelsResponseSchema)),
        wrapRequestEffectErrors,
      );

    return pipe(
      models,
      Array.filter((model) => model.visibility === "list"),
      Array.map(({ priority, ...rest }) => ({ ...rest, priority: priority ?? 0 })),
      Array.sort(Order.struct({ priority: Order.number })),
      Array.map(
        (model): ModelDetails => ({
          provider: "OpenAICodex",
          id: model.slug,
          displayName: model.display_name ?? model.slug,
          description: model.description,
          contextWindow: model.context_window,
          inputModalities: pipe(
            model.input_modalities ?? [],
            Array.filter(Schema.is(InputModality)),
          ),
          reasoningEfforts: pipe(
            model.supported_reasoning_levels,
            Option.fromNullable,
            Option.map((levels) =>
              pipe(
                levels,
                Array.map((level) => level.effort),
                Array.filter(Schema.is(ReasoningEffort)),
              ),
            ),
            Option.getOrUndefined,
          ),
          defaultReasoningEffort: pipe(
            Option.fromNullable(model.default_reasoning_level),
            Option.filter(Schema.is(ReasoningEffort)),
            Option.getOrUndefined,
          ),
          supportsReasoningSummary: model.supports_reasoning_summary_parameter,
          supportsVerbosity: model.support_verbosity,
        }),
      ),
    );
  }),
  fetchUsage: fetchCodexUsage,
  fetchIdentity: fetchCodexIdentity,
} satisfies UserModelCredentialsAdapter<"OpenAICodex">;
