import type {
  ReasoningEffort as CodexReasoningEffort,
  CodexResponsesOptions,
} from "@opencoredev/loginwithchatgpt-core";
import type { ReasoningEffort } from "#schema/index";
import { createChatGPT } from "@opencoredev/loginwithchatgpt-ai";
import { Effect, Runtime } from "effect";
import { CODEX_CLIENT_VERSION } from "#services/userModelCredentials/adapters/codex/constants";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";

export interface CreateCodexOptions extends Omit<CodexResponsesOptions, "reasoningEffort"> {
  readonly reasoningEffort?: ReasoningEffort;
}

export const createCodex = Effect.fn("createCodex")(function* (
  userId: string,
  options?: CreateCodexOptions,
) {
  const umc = yield* UserModelCredentialsProvider;
  const runtime = yield* Effect.runtime();

  const loadCredentials = () =>
    umc.getCredentials({ userId, credentialsType: "OpenAICodex" }).pipe(
      Effect.flatten,
      Effect.map((credentials) => ({
        idToken: credentials.idToken ?? undefined,
        accessToken: credentials.accessToken,
        accountId: credentials.accountId ?? undefined,
        expiresAt: credentials.expiresAt?.getTime(),
      })),
      Runtime.runPromise(runtime),
    );

  return createChatGPT({
    ...options,
    reasoningEffort: options?.reasoningEffort as CodexReasoningEffort | undefined,
    clientVersion: CODEX_CLIENT_VERSION,
    credentials: loadCredentials,
  });
});
