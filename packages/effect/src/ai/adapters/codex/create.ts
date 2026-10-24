import type { FetchFunction } from "@ai-sdk/provider-utils";
import type { CreateCodexOptions } from "#ai/adapters/codex/types";
import type { CredentialOwner } from "#types/modelAuth";
import { createOpenAI } from "@ai-sdk/openai";
import { createId } from "@paralleldrive/cuid2";
import { Array, Cause, Effect, Option, Runtime } from "effect";
import { createCodexAffinity } from "#ai/adapters/codex/affinity";
import { CODEX_BASE_URL, CODEX_PLACEHOLDER_API_KEY } from "#ai/adapters/codex/constants";
import { conversationCookieJar, memoryCookieJar } from "#ai/adapters/codex/cookies";
import { createCodexFetch } from "#ai/adapters/codex/fetch";
import { runAtFetchBoundary } from "#ai/adapters/fetchBoundary";
import { sendWithFailover } from "#ai/adapters/sendWithFailover";
import { RedisClientService } from "#services/redis";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";

export const createCodex = Effect.fn("createCodex")(function* (
  owner: CredentialOwner,
  options: CreateCodexOptions = {},
) {
  const umc = yield* UserModelCredentialsProvider;
  const redis = yield* Effect.serviceOption(RedisClientService);
  const runtime = yield* Effect.runtime<UserModelCredentialsProvider>();

  const accounts = yield* umc.listAccounts({ owner, credentialsType: "OpenAICodex" });

  if (Array.isEmptyReadonlyArray(accounts)) return yield* new Cause.NoSuchElementException();

  const affinityKey = Option.some(options.sessionId ?? `adapter:${createId()}`);
  const pinnedAccountId = Option.fromNullable(options.accountId);
  const conversation = Option.all({
    client: redis,
    conversationId: Option.fromNullable(options.sessionId),
  });
  const cookies = (accountRowId: string) =>
    Option.match(conversation, {
      onNone: () => memoryCookieJar(),
      onSome: ({ client, conversationId }) =>
        conversationCookieJar({ redis: client, conversationId, accountRowId }),
    });
  const affinity = createCodexAffinity({ cookies, run: Runtime.runPromise(runtime) });

  const codexFetch = createCodexFetch({
    options,
    affinity,
    sendWithAccount: ({ send, ...attempt }) =>
      sendWithFailover({
        ...attempt,
        provider: "OpenAICodex",
        owner,
        affinityKey,
        pinnedAccountId,
        send: (credentials) =>
          Option.match(Option.fromNullable(credentials.accountId), {
            onNone: () =>
              Promise.reject(new Error("The stored ChatGPT credentials have no account id")),
            onSome: (accountId) =>
              send({
                accessToken: credentials.accessToken,
                accountId,
                accountRowId: credentials.id,
              }),
          }),
      }).pipe(runAtFetchBoundary(runtime)),
  });

  const openai = createOpenAI({
    apiKey: CODEX_PLACEHOLDER_API_KEY,
    baseURL: CODEX_BASE_URL,
    fetch: codexFetch as FetchFunction,
  });

  return (modelId: string) => openai.responses(modelId);
});
