import { ModelProvider } from "@reintersect/database";
import { type ModelDetails, parseAuthorizationGrant } from "@reintersect/effect/schema";
import {
  GenericError,
  readToolkitMetadata,
  readToolMetadata,
  UserModelCredentials,
} from "@reintersect/effect/services";
import { Array, Effect, Layer, Option } from "effect";
import { ensureAgentsEnabled } from "#agentsFeature";
import {
  invalidateAvailableModels,
  readAvailableModels,
  writeAvailableModels,
} from "#availableModelsCache";
import { CurrentPaid } from "#client";
import { PaidRpcMiddlewareLive } from "#middleware/index";
import { ModelRPC } from "#rpc";

const summarizeVendors = (models: readonly ModelDetails[]) => ({
  models,
  availableVendors: {
    OpenAICodex: models.some((model) => model.provider === "OpenAICodex"),
    AnthropicClaudeCode: models.some((model) => model.provider === "AnthropicClaudeCode"),
  },
});

const listAndCacheModels = Effect.fn("model.listAndCacheModels")(function* (userId: string) {
  const umc = yield* UserModelCredentials.UserModelCredentialsProvider;

  const anthropic = umc
    .getCredentials({
      credentialsType: ModelProvider.AnthropicClaudeCode,
      userId,
    })
    .pipe(
      Effect.flatten,
      Effect.andThen((credentials) =>
        umc.listModels(ModelProvider.AnthropicClaudeCode, credentials),
      ),
      Effect.catchTags({
        NoSuchElementException: () => Effect.succeed<ModelDetails[]>([]),
      }),
    );

  const openai = umc
    .getCredentials({
      credentialsType: ModelProvider.OpenAICodex,
      userId,
    })
    .pipe(
      Effect.flatten,
      Effect.andThen((credentials) => umc.listModels(ModelProvider.OpenAICodex, credentials)),
      Effect.catchTags({
        NoSuchElementException: () => Effect.succeed<ModelDetails[]>([]),
      }),
    );

  const models: ModelDetails[] = yield* Effect.all([anthropic, openai]).pipe(
    Effect.tapError((error) => Effect.logError("Failed to get credentials", error)),
    Effect.mapError(() => new GenericError({ message: "Failed to get credentials" })),
    Effect.andThen(Array.flatten),
  );

  yield* writeAvailableModels(userId, models).pipe(
    Effect.tapError((error) => Effect.logError("Failed to set cached models", error)),
    Effect.mapError(() => new GenericError({ message: "Failed to set cached models" })),
  );

  return models;
});

const readToolMeta = Effect.fn("model.readToolMeta")(
  function* (slug: string) {
    const { toolkitSlug, toolName } = yield* readToolMetadata(slug).pipe(
      Effect.catchTag(
        "ComposioError",
        () => new GenericError({ message: `Failed to read metadata for tool ${slug}` }),
      ),
    );

    const toolkit = yield* readToolkitMetadata(toolkitSlug).pipe(
      Effect.orElseSucceed(() => ({ name: toolkitSlug })),
    );

    return { slug, toolName, toolkitSlug, name: toolkit.name };
  },
  Effect.onError((cause) => Effect.logError("Failed to handle model.readToolMeta", { cause })),
);

export const ModelRPCLive = ModelRPC.toLayer(
  Effect.gen(function* () {
    const umc = yield* UserModelCredentials.UserModelCredentialsProvider;

    return {
      GetToolMetas: Effect.fn("model.getToolMetas")(function* ({ toolIds }) {
        const { user, org } = yield* CurrentPaid;

        yield* ensureAgentsEnabled({ userId: user.id, orgId: org.id });

        const results = yield* Effect.forEach(
          toolIds,
          (slug) => readToolMeta(slug).pipe(Effect.option),
          { concurrency: 8 },
        );

        return Array.getSomes(results);
      }),
      GetAvailableModels: Effect.fn("model.getAvailableModels")(function* () {
        const { user, org } = yield* CurrentPaid;

        yield* ensureAgentsEnabled({ userId: user.id, orgId: org.id });

        const cachedModels = yield* readAvailableModels(user.id).pipe(
          Effect.tapError((error) => Effect.logError("Failed to get cached models", error)),
          Effect.mapError(() => new GenericError({ message: "Failed to get cached models" })),
        );

        const models =
          Option.isSome(cachedModels) && cachedModels.value.length > 0
            ? cachedModels.value
            : yield* listAndCacheModels(user.id);

        const fixtureModels = yield* UserModelCredentials.agentFixtureModelsEnabled;

        return summarizeVendors(
          fixtureModels ? [...models, ...UserModelCredentials.FIXTURE_MODEL_DETAILS] : models,
        );
      }),

      BeginOauth: Effect.fn("ModelRPCLive.BeginOauth")(function* ({ provider, preferredFlow }) {
        const { user, org } = yield* CurrentPaid;

        yield* ensureAgentsEnabled({ userId: user.id, orgId: org.id });

        return yield* umc
          .beginOauth({ credentialsType: provider, userId: user.id, preferredFlow })
          .pipe(UserModelCredentials.refineModelOauthFailure);
      }),
      PollDeviceAuth: Effect.fn("ModelRPCLive.PollDeviceAuth")(function* ({ provider }) {
        const { user, org } = yield* CurrentPaid;

        yield* ensureAgentsEnabled({ userId: user.id, orgId: org.id });

        const progress = yield* umc
          .pollDeviceAuth({ credentialsType: provider, userId: user.id })
          .pipe(UserModelCredentials.refineModelOauthFailure);

        if (progress._tag === "Authorized") {
          yield* invalidateAvailableModels(user.id);
        }

        return progress;
      }),
      CompleteOauth: Effect.fn("ModelRPCLive.CompleteOauth")(function* ({ provider, grant }) {
        const { user, org } = yield* CurrentPaid;

        yield* ensureAgentsEnabled({ userId: user.id, orgId: org.id });

        const completed = yield* umc
          .completeOauth({
            credentialsType: provider,
            userId: user.id,
            grant: parseAuthorizationGrant(grant),
          })
          .pipe(UserModelCredentials.refineModelOauthFailure);

        yield* invalidateAvailableModels(user.id);

        return completed;
      }),
    };
  }),
).pipe(Layer.provide(PaidRpcMiddlewareLive));
