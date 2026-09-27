import { ModelProvider } from "@reintersect/database";
import { type ModelDetails, parseAuthorizationGrant } from "@reintersect/effect/schema";
import {
  AnalyticsService,
  GenericError,
  readToolkitMetadata,
  readToolMetadata,
  UserModelCredentials,
} from "@reintersect/effect/services";
import { Array, Effect, Layer, Option } from "effect";
import {
  invalidateAvailableModels,
  readAvailableModels,
  writeAvailableModels,
} from "#availableModelsCache";
import { CurrentPaid } from "#client";
import { scheduleActivation } from "#marketing/scheduling";
import { PaidRpcMiddlewareLive } from "#middleware/index";
import { ModelRPC } from "#rpc";

const summarizeVendors = (models: readonly ModelDetails[]) => ({
  models,
  availableVendors: {
    OpenAICodex: models.some((model) => model.provider === "OpenAICodex"),
    AnthropicClaudeCode: models.some((model) => model.provider === "AnthropicClaudeCode"),
  },
});

const NO_MODELS: readonly ModelDetails[] = [];

const providerModels = Effect.fn("model.providerModels")(function* <MP extends ModelProvider>(
  userId: string,
  provider: MP,
) {
  const umc = yield* UserModelCredentials.UserModelCredentialsProvider;
  const skipProvider = (error: unknown) =>
    Effect.logWarning("Skipping a model provider whose credentials failed", {
      provider,
      error,
    }).pipe(Effect.as(NO_MODELS));

  return yield* umc.getCredentials({ credentialsType: provider, userId }).pipe(
    Effect.flatten,
    Effect.andThen((credentials) => umc.listModels(provider, credentials)),
    Effect.catchTags({
      NoSuchElementException: () => Effect.succeed(NO_MODELS),
      UserModelCredentialsAdapterError: skipProvider,
      UserModelCredentialsProviderError: skipProvider,
      LocalModelCredentialsStaleError: skipProvider,
      LocalModelCredentialsUnreadableError: skipProvider,
    }),
  );
});

const listAndCacheModels = Effect.fn("model.listAndCacheModels")(function* (userId: string) {
  const models: ModelDetails[] = yield* Effect.all([
    providerModels(userId, ModelProvider.AnthropicClaudeCode),
    providerModels(userId, ModelProvider.OpenAICodex),
  ]).pipe(Effect.andThen(Array.flatten));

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
    const analytics = yield* AnalyticsService;
    const umc = yield* UserModelCredentials.UserModelCredentialsProvider;

    return {
      GetToolMetas: Effect.fn("model.getToolMetas")(function* ({ toolIds }) {
        const results = yield* Effect.forEach(
          toolIds,
          (slug) => readToolMeta(slug).pipe(Effect.option),
          { concurrency: 8 },
        );

        return Array.getSomes(results);
      }),
      GetAvailableModels: Effect.fn("model.getAvailableModels")(function* () {
        const { user } = yield* CurrentPaid;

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
        const { org, member, user } = yield* CurrentPaid;

        const session = analytics.sessionFromAuth({ user, member, org });

        const begun = yield* umc
          .beginOauth({ credentialsType: provider, userId: user.id, preferredFlow })
          .pipe(
            UserModelCredentials.refineModelOauthFailure,
            Effect.tapError((failure) =>
              session.capture("model_provider_connect_failed", {
                model_provider: provider,
                flow_kind: preferredFlow ?? "Unknown",
                reason: failure._tag,
              }),
            ),
          );

        yield* session.capture("model_provider_connect_started", {
          model_provider: provider,
          flow_kind: begun.flow._tag,
        });

        return begun;
      }),
      PollDeviceAuth: Effect.fn("ModelRPCLive.PollDeviceAuth")(function* ({ provider }) {
        const { org, member, user } = yield* CurrentPaid;

        const session = analytics.sessionFromAuth({ user, member, org });

        const progress = yield* umc
          .pollDeviceAuth({ credentialsType: provider, userId: user.id })
          .pipe(
            UserModelCredentials.refineModelOauthFailure,
            Effect.tapError((failure) =>
              session.capture("model_provider_connect_failed", {
                model_provider: provider,
                flow_kind: "Device",
                reason: failure._tag,
              }),
            ),
          );

        if (progress._tag === "Authorized") {
          yield* invalidateAvailableModels(user.id);

          yield* session.capture("model_provider_connected", {
            model_provider: provider,
            flow_kind: "Device",
            $set_once: { first_model_provider_connected_at: new Date() },
          });

          yield* scheduleActivation("providerConnected", user.id);
        }

        return progress;
      }),
      CompleteOauth: Effect.fn("ModelRPCLive.CompleteOauth")(function* ({ provider, grant }) {
        const { org, member, user } = yield* CurrentPaid;

        const session = analytics.sessionFromAuth({ user, member, org });

        const completed = yield* umc
          .completeOauth({
            credentialsType: provider,
            userId: user.id,
            grant: parseAuthorizationGrant(grant),
          })
          .pipe(
            UserModelCredentials.refineModelOauthFailure,
            Effect.tapError((failure) =>
              session.capture("model_provider_connect_failed", {
                model_provider: provider,
                flow_kind: "Paste",
                reason: failure._tag,
              }),
            ),
          );

        yield* invalidateAvailableModels(user.id);

        yield* session.capture("model_provider_connected", {
          model_provider: provider,
          flow_kind: "Paste",
          email_domain: Option.getOrUndefined(
            Option.flatMap(completed.email, (email) => Array.get(email.split("@"), 1)),
          ),
          $set_once: { first_model_provider_connected_at: new Date() },
        });

        yield* scheduleActivation("providerConnected", user.id);

        return completed;
      }),
    };
  }),
).pipe(Layer.provide(PaidRpcMiddlewareLive));
