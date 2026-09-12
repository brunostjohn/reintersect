import type { FetchFunction } from "@ai-sdk/provider-utils";
import type { CreateCodexOptions } from "#ai/adapters/codex/types";
import { createOpenAI } from "@ai-sdk/openai";
import { Effect, Option, Runtime } from "effect";
import { CODEX_BASE_URL, CODEX_PLACEHOLDER_API_KEY } from "#ai/adapters/codex/constants";
import { createCodexFetch } from "#ai/adapters/codex/fetch";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";

export const createCodex = Effect.fn("createCodex")(function* (
  userId: string,
  options: CreateCodexOptions = {},
) {
  const umc = yield* UserModelCredentialsProvider;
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

  const openai = createOpenAI({
    apiKey: CODEX_PLACEHOLDER_API_KEY,
    baseURL: CODEX_BASE_URL,
    fetch: createCodexFetch({ resolveRequestContext, options }) as FetchFunction,
  });

  return (modelId: string) => openai.responses(modelId);
});
