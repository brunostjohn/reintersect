import type { AuthorizationGrant } from "#schema/authorizationGrant";
import type { PKCE } from "#schema/pkce";
import type { UserModelCredentialsAdapter } from "#services/userModelCredentials/adapters/adapterInterface";
import type { SpecificsWithoutDBAKeys } from "#types/modelAuth";
import { randomBytes } from "node:crypto";
import { HttpClient, HttpClientRequest, HttpClientResponse, UrlParams } from "@effect/platform";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { CLAUDE_CODE_USER_AGENT, OAUTH_BETA } from "#ai/adapters/claudeCode/constants";
import { AnthropicModelsResponseSchema, ClaudeCodeTokenResponseSchema } from "#schema/claudeCode";
import { InputModality, type ModelDetails, ReasoningEffort } from "#schema/index";
import {
  AUTH_URL,
  CLIENT_ID,
  REDIRECT_URI,
  REFRESH_MARGIN_MS,
  SCOPE,
  TOKEN_URL,
} from "#services/userModelCredentials/adapters/claudeCode/constants";
import { fetchClaudeCodeIdentity } from "#services/userModelCredentials/adapters/claudeCode/identity";
import { fetchClaudeCodeUsage } from "#services/userModelCredentials/adapters/claudeCode/usage";
import {
  validateAuthorizationGrant,
  wrapRequestEffectErrors,
} from "#services/userModelCredentials/adapters/utils";

const needsRefresh = Effect.fn("ClaudeCodeAdapter.needsRefresh")(function* (
  specifics: SpecificsWithoutDBAKeys<"AnthropicClaudeCode">,
) {
  const now = yield* Clock.currentTimeMillis;

  return (
    specifics.expiresAt === null ||
    new Date(specifics.expiresAt).getTime() <= now + REFRESH_MARGIN_MS
  );
});

export const ClaudeCodeAdapter = {
  pasteCallback: "ProviderPage",
  buildAuthorizeUrl: Effect.fn("ClaudeCodeAdapter.buildAuthorizeUrl")(function* (
    pkce: PKCE,
    state: string,
  ) {
    // Use UrlParams for standard params
    const params = UrlParams.fromInput({
      code: "true",
      client_id: CLIENT_ID,
      response_type: "code",
      redirect_uri: REDIRECT_URI,
      code_challenge: pkce.challenge,
      code_challenge_method: "S256",
      state,
    });

    const paramsString = UrlParams.toString(params);

    // but handle scope separately
    // because Anthropic's OAuth server expects unencoded colons in scope values
    const scopeEncoded = SCOPE.split(" ")
      .map((s) => encodeURIComponent(s).replace(/%3A/gi, ":"))
      .join("+");

    return yield* Effect.sync(
      () => ({ toString: () => `${AUTH_URL}?${paramsString}&scope=${scopeEncoded}` }) as URL,
    );
  }),
  completeCallback: Effect.fn("ClaudeCodeAdapter.completeCallback")(function* (
    grant: AuthorizationGrant,
    verifier: string,
    storedState: string,
  ) {
    const client = yield* HttpClient.HttpClient;

    const code = yield* validateAuthorizationGrant({ grant, storedState });

    const request = yield* HttpClientRequest.post(TOKEN_URL).pipe(
      HttpClientRequest.setHeaders({
        "Content-Type": "application/json",
      }),
      HttpClientRequest.bodyJson({
        code,
        grant_type: "authorization_code",
        client_id: CLIENT_ID,
        redirect_uri: REDIRECT_URI,
        code_verifier: verifier,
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
  needsRefresh,

  refreshTokenIfExpired: Effect.fn("ClaudeCodeAdapter.refreshTokenIfExpired")(function* (
    specifics: SpecificsWithoutDBAKeys<"AnthropicClaudeCode">,
  ) {
    const client = yield* HttpClient.HttpClient;

    const shouldRefresh = yield* needsRefresh(specifics);

    if (!shouldRefresh) return { refreshed: false, specifics };

    const request = yield* HttpClientRequest.post(TOKEN_URL).pipe(
      HttpClientRequest.setHeaders({
        "Content-Type": "application/json",
      }),
      HttpClientRequest.bodyJson({
        client_id: CLIENT_ID,
        grant_type: "refresh_token",
        refresh_token: specifics.refreshToken,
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

    const now = yield* Clock.currentTimeMillis;

    return {
      refreshed: true,
      specifics: {
        ...specifics,
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
        expiresAt: new Date(now + newExpiresIn * 1000),
      },
    };
  }),
  listModels: Effect.fn("ClaudeCodeAdapter.listModels")(function* ({
    accessToken,
  }: SpecificsWithoutDBAKeys<"AnthropicClaudeCode">) {
    const client = yield* HttpClient.HttpClient;

    const request = HttpClientRequest.get("https://api.anthropic.com/v1/models?limit=1000").pipe(
      HttpClientRequest.setHeaders({
        Authorization: `Bearer ${accessToken}`,
        "anthropic-version": "2023-06-01",
        "anthropic-beta": OAUTH_BETA,
        "User-Agent": CLAUDE_CODE_USER_AGENT,
      }),
    );

    const { data } = yield* client
      .execute(request)
      .pipe(
        Effect.andThen(HttpClientResponse.schemaBodyJson(AnthropicModelsResponseSchema)),
        wrapRequestEffectErrors,
      );

    return pipe(
      data,
      Array.filter((model) => model.id.startsWith("claude-")),
      Array.map(
        (model): ModelDetails => ({
          provider: "AnthropicClaudeCode",
          id: model.id,
          displayName: model.display_name,
          createdAt: model.created_at,
          contextWindow: model.max_input_tokens,
          maxOutputTokens: model.max_tokens,
          inputModalities: pipe(
            [
              "text",
              model.capabilities?.image_input?.supported ? "image" : undefined,
              model.capabilities?.pdf_input?.supported ? "pdf" : undefined,
            ],
            Array.filter(Schema.is(InputModality)),
          ),
          reasoningEfforts: pipe(
            model.capabilities?.effort,
            Option.fromNullable,
            Option.map((effort) =>
              pipe(
                ["low", "medium", "high", "xhigh", "max"] as const,
                Array.filter((level) => effort?.[level]?.supported ?? false),
                Array.filter(Schema.is(ReasoningEffort)),
              ),
            ),
            Option.getOrUndefined,
          ),
        }),
      ),
    );
  }),
  fetchUsage: fetchClaudeCodeUsage,
  fetchIdentity: fetchClaudeCodeIdentity,
} satisfies UserModelCredentialsAdapter<"AnthropicClaudeCode">;
