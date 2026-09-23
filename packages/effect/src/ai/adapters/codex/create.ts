import type { FetchFunction } from "@ai-sdk/provider-utils";
import type { CreateCodexOptions } from "#ai/adapters/codex/types";
import { createOpenAI } from "@ai-sdk/openai";
import { Effect, Option, Runtime } from "effect";
import { createCodexAffinity } from "#ai/adapters/codex/affinity";
import { CODEX_BASE_URL, CODEX_PLACEHOLDER_API_KEY } from "#ai/adapters/codex/constants";
import { conversationCookieJar, memoryCookieJar } from "#ai/adapters/codex/cookies";
import { createCodexFetch } from "#ai/adapters/codex/fetch";
import { RedisClientService } from "#services/redis";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";

export const createCodex = Effect.fn("createCodex")(function* (
  userId: string,
  options: CreateCodexOptions = {},
) {
  const umc = yield* UserModelCredentialsProvider;
  const redis = yield* Effect.serviceOption(RedisClientService);
  const runtime = yield* Effect.runtime();

  const resolveRequestContext = () =>
    umc.getCredentials({ userId, credentialsType: "OpenAICodex" }).pipe(
      Effect.flatten,
      Effect.flatMap((credentials) =>
        Effect.map(Option.fromNullable(credentials.accountId), (accountId) => ({
          accessToken: credentials.accessToken,
          accountId,
        })),
      ),
      Runtime.runPromise(runtime),
    );

  const cookies = Option.match(Option.all([redis, Option.fromNullable(options.sessionId)]), {
    onNone: () => memoryCookieJar(),
    onSome: ([client, conversationId]) => conversationCookieJar({ redis: client, conversationId }),
  });
  const affinity = createCodexAffinity({ cookies, run: Runtime.runPromise(runtime) });

  const openai = createOpenAI({
    apiKey: CODEX_PLACEHOLDER_API_KEY,
    baseURL: CODEX_BASE_URL,
    fetch: createCodexFetch({ resolveRequestContext, options, affinity }) as FetchFunction,
  });

  return (modelId: string) => openai.responses(modelId);
});
