import type { FetchFunction } from "@ai-sdk/provider-utils";
import type {
  ClaudeCodeSendWithAccount,
  CreateClaudeCodeOptions,
} from "#ai/adapters/claudeCode/types";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createId } from "@paralleldrive/cuid2";
import { Array, Cause, Effect, Option } from "effect";
import {
  ANTHROPIC_BASE_URL,
  CLAUDE_CODE_PLACEHOLDER_TOKEN,
} from "#ai/adapters/claudeCode/constants";
import { createClaudeCodeFetch } from "#ai/adapters/claudeCode/fetch";
import { getSessionId } from "#ai/adapters/claudeCode/sessionId";
import { runAtFetchBoundary } from "#ai/adapters/fetchBoundary";
import { sendWithFailover } from "#ai/adapters/sendWithFailover";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";

export const createClaudeCode = Effect.fn("createClaudeCode")(function* (
  userId: string,
  { runtime, timeouts, affinityKey, accountId }: CreateClaudeCodeOptions,
) {
  const umc = yield* UserModelCredentialsProvider;
  const credentialsRuntime = yield* Effect.runtime<UserModelCredentialsProvider>();

  yield* umc
    .listAccounts({ userId, credentialsType: "AnthropicClaudeCode" })
    .pipe(
      Effect.filterOrFail(Array.isNonEmptyReadonlyArray, () => new Cause.NoSuchElementException()),
    );

  const affinity = Option.some(affinityKey ?? `adapter:${createId()}`);
  const pinnedAccountId = Option.fromNullable(accountId);
  const sendWithAccount: ClaudeCodeSendWithAccount = ({ send, ...request }) =>
    sendWithFailover({
      ...request,
      provider: "AnthropicClaudeCode",
      userId,
      affinityKey: affinity,
      pinnedAccountId,
      send: (account) =>
        runAtFetchBoundary(runtime)(getSessionId(account.id)).then((sessionId) =>
          send({ account, sessionId }),
        ),
    }).pipe(runAtFetchBoundary(credentialsRuntime));

  return createAnthropic({
    authToken: CLAUDE_CODE_PLACEHOLDER_TOKEN,
    baseURL: ANTHROPIC_BASE_URL,
    fetch: createClaudeCodeFetch({ sendWithAccount, timeouts }) as FetchFunction,
  });
});
