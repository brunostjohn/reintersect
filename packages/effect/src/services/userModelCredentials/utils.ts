import type { ModelProviderToSpecificsKey, SpecificsWithoutDBAKeys } from "#types/modelAuth";
import { ModelProvider } from "@reintersect/database";
import { Match, Option } from "effect";
import {
  UserModelCredentialsProviderDBConnectionCause,
  UserModelCredentialsProviderError,
} from "#errors/index";

export const dbFailure = (error: unknown) =>
  new UserModelCredentialsProviderError({
    cause: new UserModelCredentialsProviderDBConnectionCause({
      originalError: Option.some(error),
    }),
  });

export const specificsEmail = <MP extends ModelProvider>(specifics: SpecificsWithoutDBAKeys<MP>) =>
  Option.fromNullable(
    "email" in specifics && typeof specifics.email === "string" ? specifics.email : null,
  );

export const specificsAccountId = <MP extends ModelProvider>(
  specifics: SpecificsWithoutDBAKeys<MP>,
) =>
  Option.fromNullable(
    "accountId" in specifics && typeof specifics.accountId === "string"
      ? specifics.accountId
      : null,
  );

const CODEX_SPECIFICS_SELECT = {
  accessToken: true,
  refreshToken: true,
  idToken: true,
  expiresAt: true,
  accountId: true,
  email: true,
  scope: true,
  tokenType: true,
} as const satisfies Record<keyof SpecificsWithoutDBAKeys<"OpenAICodex">, true>;

const CLAUDE_CODE_SPECIFICS_SELECT = {
  accessToken: true,
  refreshToken: true,
  expiresAt: true,
  accountId: true,
  email: true,
  deviceId: true,
} as const satisfies Record<keyof SpecificsWithoutDBAKeys<"AnthropicClaudeCode">, true>;

export const MODEL_AUTH_SPECIFICS_SELECT = {
  id: true,
  provider: true,
  codexProviderSpecifics: { select: CODEX_SPECIFICS_SELECT },
  anthropicClaudeCodeProviderSpecifics: { select: CLAUDE_CODE_SPECIFICS_SELECT },
} as const;

export const modelProviderToSpecificsKey = <MP extends ModelProvider>(provider: ModelProvider) =>
  Match.value(provider).pipe(
    Match.withReturnType<ModelProviderToSpecificsKey<typeof provider>>(),
    Match.when(
      Match.is(ModelProvider.OpenAICodex),
      () => "codexProviderSpecifics" as ModelProviderToSpecificsKey<typeof provider>,
    ),
    Match.when(
      Match.is(ModelProvider.AnthropicClaudeCode),
      () => "anthropicClaudeCodeProviderSpecifics" as ModelProviderToSpecificsKey<typeof provider>,
    ),
    Match.exhaustive,
  );
