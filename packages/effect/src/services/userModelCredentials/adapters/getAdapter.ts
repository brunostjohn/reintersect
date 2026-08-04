import type { ModelProvider } from "@reintersect/database";
import type { UserModelCredentialsAdapter } from "#services/userModelCredentials/adapters/adapterInterface";
import { Match } from "effect";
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
