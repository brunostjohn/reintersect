import type { ChatGPTTokens, CodexResponsesOptions } from "@opencoredev/loginwithchatgpt-core";
import { createChatGPT } from "@opencoredev/loginwithchatgpt-ai";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";

export const createCodex = Effect.fn("createChatGPT")(function* (
  userId: string,
  options?: CodexResponsesOptions,
) {
  const umc = yield* UserModelCredentialsProvider;
  const db = yield* PrismaService;

  const credentials = yield* umc
    .getCredentials({ userId, credentialsType: "OpenAICodex" })
    .pipe(Effect.flatten);

  let newTokens: ChatGPTTokens | undefined;

  const provider = createChatGPT({
    ...options,
    credentials: {
      idToken: credentials.idToken ?? undefined,
      accessToken: credentials.accessToken ?? undefined,
      refreshToken: credentials.refreshToken ?? undefined,
      accountId: credentials.accountId ?? undefined,
    },
    onRefresh: (tokens) => {
      newTokens = tokens;
    },
  });

  yield* Effect.addFinalizer(
    Effect.fn("createCodex.saveTokensIfNew")(
      function* () {
        if (!newTokens) return;

        const auth = yield* db.thirdPartyModelAuth
          .findFirst({
            where: {
              userId,
              provider: "OpenAICodex",
            },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        yield* db.thirdPartyModelAuth.update({
          where: {
            id: auth.id,
          },
          data: {
            codexProviderSpecifics: {
              update: {
                accessToken: newTokens.accessToken,
                refreshToken: newTokens.refreshToken,
                idToken: newTokens.idToken,
                accountId: newTokens.accountId,
              },
            },
          },
        });

        return provider;
      },
      Effect.catchAll(
        Effect.fn(function* (e) {
          yield* Effect.logError(e);
        }),
      ),
    ),
  );

  return provider;
});
