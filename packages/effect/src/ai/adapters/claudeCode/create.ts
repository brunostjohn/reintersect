import type { FetchFunction } from "@ai-sdk/provider-utils";
import type { CreateClaudeCodeOptions } from "#ai/adapters/claudeCode/types";
import { createAnthropic } from "@ai-sdk/anthropic";
import { Effect, Runtime } from "effect";
import { ANTHROPIC_BASE_URL } from "#ai/adapters/claudeCode/constants";
import { createClaudeCodeFetch } from "#ai/adapters/claudeCode/fetch";
import { getSessionId } from "#ai/adapters/claudeCode/sessionId";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";

export const createClaudeCode = Effect.fn("createClaudeCode")(function* (
  userId: string,
  { runtime, timeouts }: CreateClaudeCodeOptions,
) {
  const umc = yield* UserModelCredentialsProvider;
  const credentialsRuntime = yield* Effect.runtime();

  const account = yield* umc
    .getCredentials({ userId, credentialsType: "AnthropicClaudeCode" })
    .pipe(Effect.flatten);

  const resolveRequestContext = async () => {
    const current = await umc
      .getCredentials({ userId, credentialsType: "AnthropicClaudeCode" })
      .pipe(Effect.flatten, Runtime.runPromise(credentialsRuntime));
    const sessionId = await getSessionId(current.id).pipe(Runtime.runPromise(runtime));

    return { account: current, sessionId };
  };

  return createAnthropic({
    authToken: account.accessToken,
    baseURL: ANTHROPIC_BASE_URL,
    fetch: createClaudeCodeFetch({ resolveRequestContext, timeouts }) as FetchFunction,
  });
});
