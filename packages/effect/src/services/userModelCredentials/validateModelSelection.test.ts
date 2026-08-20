import type { ModelDetails } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { ConfigProvider, Effect, Layer, Option } from "effect";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";
import { validateModelSelection } from "#services/userModelCredentials/validateModelSelection";

const CODEX_MODEL: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-5.6-sol",
  displayName: "GPT-5.6-Sol",
  reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
};

const CLAUDE_MODEL: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-opus-5",
  displayName: "Claude Opus 5",
  reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
};

const ProviderStub = Layer.succeed(UserModelCredentialsProvider, {
  getCredentials: () => Effect.succeed(Option.some({ accessToken: "access-1" })),
  listModels: (provider: ModelProvider) =>
    Effect.succeed(provider === ModelProvider.OpenAICodex ? [CODEX_MODEL] : [CLAUDE_MODEL]),
} as unknown as typeof UserModelCredentialsProvider.Service);

const CredentiallessStub = Layer.succeed(UserModelCredentialsProvider, {
  getCredentials: () => Effect.succeed(Option.none()),
  listModels: () => Effect.succeed([]),
} as unknown as typeof UserModelCredentialsProvider.Service);

const withFixtureConfig = (entries: Record<string, string>) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map(Object.entries(entries))));

describe("validateModelSelection", () => {
  it.effect("hands Codex the max effort it advertises", () =>
    Effect.gen(function* () {
      const { reasoningEffortToUse } = yield* validateModelSelection({
        modelProvider: ModelProvider.OpenAICodex,
        userId: "usr_1",
        modelId: CODEX_MODEL.id,
        reasoningEffort: "max",
      });

      expect(reasoningEffortToUse).toBe("max");
    }).pipe(Effect.provide(ProviderStub)),
  );

  it.effect("folds max into xhigh for Claude Code", () =>
    Effect.gen(function* () {
      const { reasoningEffortToUse } = yield* validateModelSelection({
        modelProvider: ModelProvider.AnthropicClaudeCode,
        userId: "usr_1",
        modelId: CLAUDE_MODEL.id,
        reasoningEffort: "max",
      });

      expect(reasoningEffortToUse).toBe("xhigh");
    }).pipe(Effect.provide(ProviderStub)),
  );

  it.effect("passes lower efforts through untouched", () =>
    Effect.gen(function* () {
      const { reasoningEffortToUse } = yield* validateModelSelection({
        modelProvider: ModelProvider.OpenAICodex,
        userId: "usr_1",
        modelId: CODEX_MODEL.id,
        reasoningEffort: "high",
      });

      expect(reasoningEffortToUse).toBe("high");
    }).pipe(Effect.provide(ProviderStub)),
  );

  it.effect("rejects an effort the model does not advertise", () =>
    Effect.gen(function* () {
      const error = yield* validateModelSelection({
        modelProvider: ModelProvider.OpenAICodex,
        userId: "usr_1",
        modelId: CODEX_MODEL.id,
        reasoningEffort: "ultra" as never,
      }).pipe(Effect.flip);

      if (error._tag !== "ReasoningEffortUnsupportedError") {
        return expect.unreachable(`expected a rejection, got ${error._tag}`);
      }

      expect(error.modelId).toBe(CODEX_MODEL.id);
      expect(error.supported).toStrictEqual(CODEX_MODEL.reasoningEfforts);
    }).pipe(Effect.provide(ProviderStub)),
  );

  it.effect("passes fixture models without credentials when the flag is on locally", () =>
    Effect.gen(function* () {
      const { reasoningEffortToUse } = yield* validateModelSelection({
        modelProvider: ModelProvider.AnthropicClaudeCode,
        userId: "usr_1",
        modelId: "fixture:echo",
        reasoningEffort: "medium",
      });

      expect(reasoningEffortToUse).toBe("medium");
    }).pipe(
      withFixtureConfig({ AGENT_FIXTURE_MODELS: "1", APP_STAGE: "local-dev" }),
      Effect.provide(CredentiallessStub),
    ),
  );

  it.effect("rejects unknown fixture ids even with the flag on", () =>
    Effect.gen(function* () {
      const error = yield* validateModelSelection({
        modelProvider: ModelProvider.AnthropicClaudeCode,
        userId: "usr_1",
        modelId: "fixture:not-a-model",
      }).pipe(Effect.flip);

      expect(error._tag).toBe("ModelNotAvailableError");
    }).pipe(
      withFixtureConfig({ AGENT_FIXTURE_MODELS: "1", APP_STAGE: "local-dev" }),
      Effect.provide(CredentiallessStub),
    ),
  );

  it.effect("fails closed when the flag is off", () =>
    Effect.gen(function* () {
      const error = yield* validateModelSelection({
        modelProvider: ModelProvider.AnthropicClaudeCode,
        userId: "usr_1",
        modelId: "fixture:echo",
      }).pipe(Effect.flip);

      expect(error._tag).toBe("ModelCredentialsMissingError");
    }).pipe(
      withFixtureConfig({ APP_STAGE: "local-dev" }),
      Effect.provide(CredentiallessStub),
    ),
  );

  it.effect("fails closed outside local development even with the flag on", () =>
    Effect.gen(function* () {
      const error = yield* validateModelSelection({
        modelProvider: ModelProvider.AnthropicClaudeCode,
        userId: "usr_1",
        modelId: "fixture:echo",
      }).pipe(Effect.flip);

      expect(error._tag).toBe("ModelCredentialsMissingError");
    }).pipe(
      withFixtureConfig({ AGENT_FIXTURE_MODELS: "1", APP_STAGE: "production" }),
      Effect.provide(CredentiallessStub),
    ),
  );
});
