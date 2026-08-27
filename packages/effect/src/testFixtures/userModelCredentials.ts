import type { ModelProvider } from "@reintersect/database";
import type { ModelDetails } from "#schema/index";
import type {
  AllPossibleModelAuthTypesWithIgnoredDBAKeys,
  GetCredentialsOptions,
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
    listModels: () => Effect.succeed(options?.models ?? TEST_MODEL_DETAILS),
    beginOauth: () => Effect.die(new Error("beginOauth is not stubbed in tests")),
    completeOauth: () => Effect.die(new Error("completeOauth is not stubbed in tests")),
    pollDeviceAuth: () => Effect.die(new Error("pollDeviceAuth is not stubbed in tests")),
  });

export const UserModelCredentialsTestLayer = makeUserModelCredentialsTestLayer();
