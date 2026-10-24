import type { FetchFunction } from "@ai-sdk/provider-utils";
import type {
  ClaudeCodeSendWithAccount,
  CreateClaudeCodeOptions,
} from "#ai/adapters/claudeCode/types";
import type { CredentialOwner } from "#types/modelAuth";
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
  owner: CredentialOwner,
  { runtime, affinityKey, accountId }: CreateClaudeCodeOptions,
) {
  const umc = yield* UserModelCredentialsProvider;
  const credentialsRuntime = yield* Effect.runtime<UserModelCredentialsProvider>();

  yield* umc
    .listAccounts({ owner, credentialsType: "AnthropicClaudeCode" })
    .pipe(
      Effect.filterOrFail(Array.isNonEmptyReadonlyArray, () => new Cause.NoSuchElementException()),
    );

  const affinity = Option.some(affinityKey ?? `adapter:${createId()}`);
  const pinnedAccountId = Option.fromNullable(accountId);
  const sendWithAccount: ClaudeCodeSendWithAccount = ({ send, ...request }) =>
    sendWithFailover({
      ...request,
      provider: "AnthropicClaudeCode",
      owner,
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
    fetch: createClaudeCodeFetch({ sendWithAccount }) as FetchFunction,
  });
});
