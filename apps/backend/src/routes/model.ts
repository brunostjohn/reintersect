import { type ModelDetails, parseAuthorizationGrant } from "@reintersect/effect/schema";
import {
  AnalyticsService,
  GenericError,
  listPoolModels,
  readToolkitMetadata,
  readToolMetadata,
  readWorkspacePool,
  UserModelCredentials,
} from "@reintersect/effect/services";
import { Array, Effect, Layer, Option, pipe } from "effect";
import { listAndCacheModels, readAvailableModels } from "#availableModelsCache";
import { CurrentPaid } from "#client";
import { PaidRpcMiddlewareLive } from "#middleware/index";
import { refreshAccountUsage } from "#refreshAccountUsage";
import { requireAdminOrOwner } from "#routes/integrations.utils";
import { recordConnected, resolveConnectOwner } from "#routes/modelConnect";
import { ModelRPC } from "#rpc";

const POOL_LISTING_CONCURRENCY = 4;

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
      GetAvailableModels: Effect.fn("model.getAvailableModels")(function* (options) {
        const { user } = yield* CurrentPaid;

        const cachedModels = yield* Effect.if(options?.refresh === true, {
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
      GetWorkspacePoolModels: Effect.fn("ModelRPCLive.GetWorkspacePoolModels")(function* () {
        const { org, member } = yield* CurrentPaid;

        yield* requireAdminOrOwner(member);

        const entries = yield* readWorkspacePool({ organizationId: org.id }).pipe(
          Effect.catchTag("UserModelCredentialsProviderError", (error) =>
            Effect.logError("Failed to read the workspace pool", { reason: error.cause._tag }).pipe(
              Effect.zipRight(
                Effect.fail(new GenericError({ message: "Failed to read the workspace pool" })),
              ),
            ),
          ),
        );
        const listings = yield* Effect.forEach(
          entries,
          ({ owner, provider, authId }) => listPoolModels({ owner, provider, accountId: authId }),
          { concurrency: POOL_LISTING_CONCURRENCY },
        );

        return summarizeVendors(
          pipe(
            listings,
            Array.flatten,
            Array.dedupeWith(
              (left, right) => left.provider === right.provider && left.id === right.id,
            ),
          ),
        );
      }),

      BeginOauth: Effect.fn("ModelRPCLive.BeginOauth")(function* ({
        provider,
        preferredFlow,
        owner,
      }) {
        const { org, member, user } = yield* CurrentPaid;

        const session = analytics.sessionFromAuth({ user, member, org });
        const { credentialOwner } = yield* resolveConnectOwner(owner);

        const begun = yield* umc
          .beginOauth({
            credentialsType: provider,
            userId: user.id,
            owner: credentialOwner,
            preferredFlow,
          })
          .pipe(
            UserModelCredentials.refineModelOauthFailure,
            Effect.tapError((failure) =>
              session.capture("model_provider_connect_failed", {
                model_provider: provider,
                flow_kind: preferredFlow ?? "Unknown",
                owner,
                reason: failure._tag,
              }),
            ),
          );

        yield* session.capture("model_provider_connect_started", {
          model_provider: provider,
          flow_kind: begun.flow._tag,
          owner,
        });

        return begun;
      }),
      PollDeviceAuth: Effect.fn("ModelRPCLive.PollDeviceAuth")(function* ({ provider, owner }) {
        const { org, member, user } = yield* CurrentPaid;

        const session = analytics.sessionFromAuth({ user, member, org });
        const { credentialOwner, connectedByMemberId } = yield* resolveConnectOwner(owner);

        const progress = yield* umc
          .pollDeviceAuth({
            credentialsType: provider,
            userId: user.id,
            owner: credentialOwner,
            connectedByMemberId,
          })
          .pipe(
            UserModelCredentials.refineModelOauthFailure,
            Effect.tapError((failure) =>
              session.capture("model_provider_connect_failed", {
                model_provider: provider,
                flow_kind: "Device",
                owner,
                reason: failure._tag,
              }),
            ),
          );

        if (progress._tag === "Authorized") {
          yield* recordConnected({
            owner,
            provider,
            flowKind: "Device",
            outcome: progress.outcome,
            email: progress.email,
          });
        }

        return progress;
      }),
      CompleteOauth: Effect.fn("ModelRPCLive.CompleteOauth")(function* ({
        provider,
        grant,
        owner,
      }) {
        const { org, member, user } = yield* CurrentPaid;

        const session = analytics.sessionFromAuth({ user, member, org });
        const { credentialOwner, connectedByMemberId } = yield* resolveConnectOwner(owner);

        const completed = yield* umc
          .completeOauth({
            credentialsType: provider,
            userId: user.id,
            owner: credentialOwner,
            connectedByMemberId,
            grant: parseAuthorizationGrant(grant),
          })
          .pipe(
            UserModelCredentials.refineModelOauthFailure,
            Effect.tapError((failure) =>
              session.capture("model_provider_connect_failed", {
                model_provider: provider,
                flow_kind: "Paste",
                owner,
                reason: failure._tag,
              }),
            ),
          );

        yield* recordConnected({
          owner,
          provider,
          flowKind: "Paste",
          outcome: completed.outcome,
          email: completed.email,
        });

        return completed;
      }),
    };
  }),
).pipe(Layer.provide(PaidRpcMiddlewareLive));
