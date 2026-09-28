import type { ModelDetails } from "@reintersect/effect/schema";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { LocalModelCredentialsStaleError } from "@reintersect/effect/errors";
import { RedisClientService, UserModelCredentialsProvider } from "@reintersect/effect/services";
import { Array, ConfigProvider, Effect, Layer, Option } from "effect";
import { resolveCircleAgentModel } from "./model";

const USER_ID = "circle-agent-model-user";
const FAILED_AT = new Date("2026-09-20T09:00:00.000Z");

const CLAUDE_MODEL: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-sonnet-5",
  displayName: "Claude Sonnet 5",
  reasoningEfforts: ["low", "medium", "high"],
};

const CODEX_MODEL: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-5.6-luna",
  displayName: "GPT-5.6-Luna",
  reasoningEfforts: ["low", "medium", "high"],
};

interface CredentialRow {
  readonly refreshFailedAt: Date | null;
}

interface ModelLayerOptions {
  readonly connected: ReadonlyArray<ModelProvider>;
  readonly models?: ReadonlyArray<ModelDetails>;
  readonly stale?: ReadonlyArray<ModelProvider>;
  readonly rows?: ReadonlyArray<CredentialRow>;
}

const credentialLookups: unknown[] = [];

const modelLayer = ({ connected, models, stale, rows }: ModelLayerOptions) =>
  Layer.mergeAll(
    Layer.succeed(PrismaService, {
      thirdPartyModelAuth: {
        findMany: (args: unknown) =>
          Effect.sync(() => {
            credentialLookups.push(args);

            return rows ?? [];
          }),
      },
    } as never),
    Layer.succeed(RedisClientService, {
      get: () => Effect.succeed(null),
      set: () => Effect.succeed(true),
    } as never),
    KeyValueStore.layerMemory,
    Layer.succeed(UserModelCredentialsProvider, {
      getCredentials: ({ credentialsType }: { readonly credentialsType: ModelProvider }) =>
        Array.contains(stale ?? [], credentialsType)
          ? Effect.fail(new LocalModelCredentialsStaleError({ provider: credentialsType }))
          : Effect.succeed(
              Array.contains(connected, credentialsType)
                ? Option.some({ id: `${credentialsType}-credentials` })
                : Option.none(),
            ),
      listModels: (provider: ModelProvider) =>
        Effect.succeed(
          Array.filter(
            models ?? [CLAUDE_MODEL, CODEX_MODEL],
            (model) => model.provider === provider,
          ),
        ),
      beginOauth: () => Effect.die("beginOauth is not stubbed in tests"),
      completeOauth: () => Effect.die("completeOauth is not stubbed in tests"),
      pollDeviceAuth: () => Effect.die("pollDeviceAuth is not stubbed in tests"),
    } as never),
  );

const withEmptyConfig = Effect.withConfigProvider(ConfigProvider.fromMap(new Map()));

const resetLookups = Effect.sync(() => {
  credentialLookups.length = 0;
});

const resolveFailure = resolveCircleAgentModel({ userId: USER_ID }).pipe(
  Effect.catchTag("PrismaConnectionError", Effect.die),
  Effect.flip,
);

describe("resolveCircleAgentModel", () => {
  it.effect("returns the member's own model on their own credentials", () =>
    Effect.gen(function* () {
      yield* resetLookups;

      const route = yield* resolveCircleAgentModel({ userId: USER_ID });

      expect(route.kind).toBe("subscription");
      expect(route).toMatchObject({
        model: CLAUDE_MODEL,
        modelProvider: ModelProvider.AnthropicClaudeCode,
        reasoningEffort: "low",
        userId: USER_ID,
      });
      expect(credentialLookups).toHaveLength(0);
    }).pipe(
      withEmptyConfig,
      Effect.provide(
        modelLayer({
          connected: [ModelProvider.AnthropicClaudeCode, ModelProvider.OpenAICodex],
        }),
      ),
    ),
  );

  it.effect("runs on Codex when that is the only model the member connected", () =>
    Effect.gen(function* () {
      const route = yield* resolveCircleAgentModel({ userId: USER_ID });

      expect(route).toMatchObject({ model: CODEX_MODEL, modelProvider: ModelProvider.OpenAICodex });
    }).pipe(
      withEmptyConfig,
      Effect.provide(modelLayer({ connected: [ModelProvider.OpenAICodex] })),
    ),
  );

  it.effect("fails with none when the member has no model connected", () =>
    Effect.gen(function* () {
      yield* resetLookups;

      const error = yield* resolveFailure;

      expect(error._tag).toBe("CircleAgentModelUnavailableError");
      expect(error.reason).toBe("none");
      expect(credentialLookups).toStrictEqual([
        { where: { userId: USER_ID, provider: undefined }, select: { refreshFailedAt: true } },
      ]);
    }).pipe(withEmptyConfig, Effect.provide(modelLayer({ connected: [] }))),
  );

  it.effect("fails with stale when every connected model needs a new sign-in", () =>
    Effect.gen(function* () {
      const error = yield* resolveFailure;

      expect(error._tag).toBe("CircleAgentModelUnavailableError");
      expect(error.reason).toBe("stale");
    }).pipe(
      withEmptyConfig,
      Effect.provide(
        modelLayer({
          connected: [ModelProvider.AnthropicClaudeCode, ModelProvider.OpenAICodex],
          stale: [ModelProvider.AnthropicClaudeCode, ModelProvider.OpenAICodex],
          rows: [{ refreshFailedAt: FAILED_AT }, { refreshFailedAt: FAILED_AT }],
        }),
      ),
    ),
  );

  it.effect("uses a healthy model when only another one needs a new sign-in", () =>
    Effect.gen(function* () {
      const route = yield* resolveCircleAgentModel({ userId: USER_ID });

      expect(route).toMatchObject({ modelProvider: ModelProvider.OpenAICodex });
    }).pipe(
      withEmptyConfig,
      Effect.provide(
        modelLayer({
          connected: [ModelProvider.AnthropicClaudeCode, ModelProvider.OpenAICodex],
          stale: [ModelProvider.AnthropicClaudeCode],
        }),
      ),
    ),
  );

  it.effect("never falls back to a platform model when no member model is usable", () =>
    Effect.gen(function* () {
      const error = yield* resolveFailure;

      expect(error._tag).toBe("CircleAgentModelUnavailableError");
      expect(error.reason).toBe("none");
    }).pipe(
      withEmptyConfig,
      Effect.provide(
        modelLayer({
          connected: [ModelProvider.AnthropicClaudeCode, ModelProvider.OpenAICodex],
          models: [],
          rows: [{ refreshFailedAt: null }, { refreshFailedAt: null }],
        }),
      ),
    ),
  );
});
