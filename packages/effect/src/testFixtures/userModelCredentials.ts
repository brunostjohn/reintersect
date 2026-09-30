import type { ModelProvider } from "@reintersect/database";
import type { ModelDetails } from "#schema/index";
import type {
  AllPossibleModelAuthTypesWithIgnoredDBAKeys,
  GetCredentialsOptions,
  ListAccountsOptions,
  ModelAccount,
} from "#types/modelAuth";
import { Effect, Layer, Option } from "effect";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";

const TEST_MODEL_DETAILS: readonly ModelDetails[] = [
  {
    provider: "OpenAICodex",
    id: "gpt-5.5",
    displayName: "GPT 5.5",
    description: "Codex test model",
  },
  {
    provider: "AnthropicClaudeCode",
    id: "claude-opus-4-5",
    displayName: "Claude Opus 4.5",
    description: "Claude test model",
  },
];

const testAccount = (provider: ModelProvider) =>
  ({
    id: `test:${provider}`,
    provider,
    createdAt: new Date(0),
    refreshFailedAt: Option.none(),
    limitedUntil: Option.none(),
    session: Option.none(),
    weekly: Option.none(),
    usingExtraUsage: false,
    usageObservedAt: Option.none(),
    kind: Option.none(),
    scoped: [],
  }) satisfies ModelAccount;

interface UserModelCredentialsTestOptions {
  hasCredentials?: boolean;
  models?: readonly ModelDetails[];
}

export const makeUserModelCredentialsTestLayer = (options?: UserModelCredentialsTestOptions) =>
  Layer.succeed(UserModelCredentialsProvider, {
    getCredentials: <MP extends ModelProvider>(_options: GetCredentialsOptions<MP>) =>
      Effect.succeed(
        (options?.hasCredentials ?? true)
          ? Option.some({} as AllPossibleModelAuthTypesWithIgnoredDBAKeys<MP>)
          : Option.none<AllPossibleModelAuthTypesWithIgnoredDBAKeys<MP>>(),
      ),
    listAccounts: ({ credentialsType }: ListAccountsOptions<ModelProvider>) =>
      Effect.succeed((options?.hasCredentials ?? true) ? [testAccount(credentialsType)] : []),
    recordUsage: () => Effect.void,
    markLimited: () => Effect.void,
    markRevoked: () => Effect.void,
    fetchAccountUsage: () => Effect.succeed(Option.none()),
    refreshAccountIdentity: () => Effect.succeed(false),
    listModels: () => Effect.succeed(options?.models ?? TEST_MODEL_DETAILS),
    beginOauth: () => Effect.die(new Error("beginOauth is not stubbed in tests")),
    completeOauth: () => Effect.die(new Error("completeOauth is not stubbed in tests")),
    pollDeviceAuth: () => Effect.die(new Error("pollDeviceAuth is not stubbed in tests")),
  });

export const UserModelCredentialsTestLayer = makeUserModelCredentialsTestLayer();
