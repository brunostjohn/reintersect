import type { ModelProvider } from "@reintersect/database";
import {
  type ConnectOutcome,
  type ModelDetails,
  parseAuthorizationGrant,
} from "@reintersect/effect/schema";
import {
  AnalyticsService,
  GenericError,
  readToolkitMetadata,
  readToolMetadata,
  UserModelCredentials,
} from "@reintersect/effect/services";
import { Array, Effect, Layer, Option } from "effect";
import {
  listAndCacheModels,
  readAvailableModels,
  refreshAvailableModels,
} from "#availableModelsCache";
import { CurrentPaid } from "#client";
import { scheduleActivation } from "#marketing/scheduling";
import { PaidRpcMiddlewareLive } from "#middleware/index";
import { refreshAccountUsage } from "#refreshAccountUsage";
import { ModelRPC } from "#rpc";

const summarizeVendors = (models: readonly ModelDetails[]) => ({
  models,
  availableVendors: {
    OpenAICodex: models.some((model) => model.provider === "OpenAICodex"),
    AnthropicClaudeCode: models.some((model) => model.provider === "AnthropicClaudeCode"),
  },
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

interface ConnectedAccountsOptions {
  readonly userId: string;
  readonly provider: ModelProvider;
  readonly outcome: ConnectOutcome;
}

const connectedAccounts = Effect.fn("ModelRPCLive.connectedAccounts")(function* ({
  userId,
  provider,
  outcome,
}: ConnectedAccountsOptions) {
  const umc = yield* UserModelCredentials.UserModelCredentialsProvider;

  const accountCount = yield* umc.listAccounts({ userId, credentialsType: provider }).pipe(
    Effect.map(Array.length),
    Effect.tapError((error) =>
      Effect.logWarning("Failed to count model accounts for analytics", {
        provider,
        reason: error._tag,
      }),
    ),
    Effect.orElseSucceed(() => 1),
  );

  return {
    is_additional_account: outcome === "Added" && accountCount > 1,
    account_count: accountCount,
  };
});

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
      RefreshAccountUsage: Effect.fn("ModelRPCLive.RefreshAccountUsage")(function* () {
        const { user } = yield* CurrentPaid;

        return yield* refreshAccountUsage(user.id);
      }),
      GetAvailableModels: Effect.fn("model.getAvailableModels")(function* ({ refresh } = {}) {
        const { user } = yield* CurrentPaid;

        const cachedModels = yield* Effect.if(refresh === true, {
          onTrue: () => Effect.succeed(Option.none<readonly ModelDetails[]>()),
          onFalse: () =>
            readAvailableModels(user.id).pipe(
              Effect.tapError((error) => Effect.logError("Failed to get cached models", error)),
              Effect.mapError(() => new GenericError({ message: "Failed to get cached models" })),
            ),
        });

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
          yield* refreshAvailableModels(user.id);

          const accounts = yield* connectedAccounts({
            userId: user.id,
            provider,
            outcome: progress.outcome,
          });

          yield* session.capture("model_provider_connected", {
            model_provider: provider,
            flow_kind: "Device",
            ...accounts,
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

        yield* refreshAvailableModels(user.id);

        const accounts = yield* connectedAccounts({
          userId: user.id,
          provider,
          outcome: completed.outcome,
        });

        yield* session.capture("model_provider_connected", {
          model_provider: provider,
          flow_kind: "Paste",
          email_domain: Option.getOrUndefined(
            Option.flatMap(completed.email, (email) => Array.get(email.split("@"), 1)),
          ),
          ...accounts,
          $set_once: { first_model_provider_connected_at: new Date() },
        });

        yield* scheduleActivation("providerConnected", user.id);

        return completed;
      }),
    };
  }),
).pipe(Layer.provide(PaidRpcMiddlewareLive));
