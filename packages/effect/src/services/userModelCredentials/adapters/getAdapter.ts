import type { ModelProvider } from "@reintersect/database";
import type { UserModelCredentialsAdapter } from "#services/userModelCredentials/adapters/adapterInterface";
import { Effect, Match, Option } from "effect";
import {
  UserModelCredentialsAdapterError,
  UserModelCredentialsAdapterNotFoundCause,
} from "#errors/index";
import { ClaudeCodeAdapter, CodexAdapter } from "#services/userModelCredentials/adapters/index";

export const getAdapter = <MP extends ModelProvider>(provider: ModelProvider) =>
  Match.value(provider).pipe(
    Match.when(
      Match.is("OpenAICodex"),
      () => CodexAdapter.CodexAdapter as UserModelCredentialsAdapter<typeof provider>,
    ),
    Match.when(
      Match.is("AnthropicClaudeCode"),
      () => ClaudeCodeAdapter.ClaudeCodeAdapter as UserModelCredentialsAdapter<typeof provider>,
    ),
    Match.option,
  );

export const resolveAdapter = <MP extends ModelProvider>(provider: MP) =>
  getAdapter<MP>(provider).pipe(
    Effect.catchTags({
      NoSuchElementException: (e) =>
        Effect.fail(
          new UserModelCredentialsAdapterError({
            cause: new UserModelCredentialsAdapterNotFoundCause({
              originalError: Option.some(e),
            }),
          }),
        ),
    }),
  );
