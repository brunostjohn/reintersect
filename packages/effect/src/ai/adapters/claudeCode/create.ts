import type { ClaudeCodeTokenResponse } from "#schema/claudeCode";
import type { CreateClaudeCodeOptions } from "./types";
import { createAnthropic } from "@ai-sdk/anthropic";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { createClaudeCodeFetch } from "#ai/adapters/claudeCode/fetch";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";

export const createClaudeCode = Effect.fn("createClaudeCode")(function* (
  userId: string,
  { runtime, timeouts }: CreateClaudeCodeOptions,
) {
  const umc = yield* UserModelCredentialsProvider;
  const db = yield* PrismaService;

  const credentials = yield* umc
    .getCredentials({ userId, credentialsType: "AnthropicClaudeCode" })
    .pipe(Effect.flatten);

  let newTokens: ClaudeCodeTokenResponse | undefined;

  const _fetch = createClaudeCodeFetch({
    runtime,
    timeouts,
    tokens: credentials,
    onRefresh: (tokens) => {
      newTokens = tokens;
    },
  }) as typeof fetch;

  const anthropic = createAnthropic({
    apiKey: "fake-api-key-we-are-using-oauth",
    baseURL: "https://api.anthropic.com/v1",
    fetch: _fetch,
  });

  yield* Effect.addFinalizer(
    Effect.fn("createClaudeCode.saveTokensIfNew")(
      function* () {
        if (!newTokens) return;

        const auth = yield* db.thirdPartyModelAuth
          .findFirst({
            where: {
              userId,
              provider: "AnthropicClaudeCode",
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        yield* db.thirdPartyModelAuth.update({
          where: {
            id: auth.id,
          },
          data: {
            anthropicClaudeCodeProviderSpecifics: {
              update: {
                ...newTokens,
              },
            },
          },
        });

        return anthropic;
      },
      Effect.catchAll(
        Effect.fn(function* (e) {
          yield* Effect.logError(e);
        }),
      ),
    ),
  );

  return anthropic;
});
