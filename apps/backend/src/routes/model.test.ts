import type { ModelDetails } from "@reintersect/effect/schema";
import { Headers, KeyValueStore } from "@effect/platform";
import { Rpc } from "@effect/rpc";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobs } from "@reintersect/background-jobs";
import {
  UserModelCredentialsAdapterError,
  UserModelCredentialsAdapterFailedToExecuteRequestCause,
} from "@reintersect/effect/errors";
import {
  Composio,
  Drizzle,
  GenericError,
  RedisClientService,
  UserModelCredentials,
} from "@reintersect/effect/services";
import { AnalyticsTestLayer, makeUserModelCredentialsTestLayer } from "@reintersect/effect/test";
import { ConfigProvider, Effect, Exit, Layer, Option, Schema } from "effect";
import { vi } from "vitest";
import { readAvailableModels, refreshAvailableModels } from "#availableModelsCache";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { ModelRPCLive } from "#routes/model";
import { ModelRPC } from "#rpc";
import { BetterAuth, ProductUsage } from "#services/index";

vi.mock("#middleware/index", async () => {
  const { Layer: TestLayer } = await import("effect");

  return { PaidRpcMiddlewareLive: TestLayer.empty };
});

vi.mock("#services/index", async () => {
  const { Context } = await import("effect");

  return {
    BetterAuth: Context.GenericTag("@reintersect/backend/services/betterAuth/BetterAuth"),
    ProductUsage: Context.GenericTag("@reintersect/backend/services/ProductUsage"),
  };
});

const CODEX_MODEL: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-6-sol",
  displayName: "GPT-6-Sol",
};

const OLD_MODEL: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-opus-4-6",
  displayName: "Claude Opus",
};

const identity = new Paid({
  paid: true,
  org: { id: "org", name: "Test" },
  member: {
    id: "member",
    role: "owner",
    userId: "user",
    organizationId: "org",
    createdAt: new Date(0),
  },
  session: { userId: "user", activeOrganizationId: "org" },
  user: { id: "user", email: "test@example.com" },
});

const providers = Layer.effect(
  UserModelCredentials.UserModelCredentialsProvider,
  Effect.gen(function* () {
    const credentials = yield* UserModelCredentials.UserModelCredentialsProvider;

    return {
      ...credentials,
      listModels: (provider: ModelDetails["provider"]) =>
        Effect.succeed(provider === "OpenAICodex" ? [CODEX_MODEL] : [OLD_MODEL]),
    };
  }),
).pipe(Layer.provide(makeUserModelCredentialsTestLayer()));

const dependencies = Layer.mergeAll(
  AnalyticsTestLayer,
  KeyValueStore.layerMemory,
  Layer.succeed(RedisClientService, {
    get: () => Effect.succeed(null),
    set: () => Effect.succeed(true),
    expire: () => Effect.succeed(true),
  } as never),
  Layer.succeed(BackgroundJobs, {} as never),
  Layer.succeed(BetterAuth, {} as never),
  Layer.succeed(ProductUsage, { recordFromHeaders: () => Effect.void } as never),
  Layer.succeed(Composio, {} as never),
  Layer.succeed(Drizzle, {} as never),
);

const handlers = ModelRPCLive.pipe(Layer.provideMerge(Layer.merge(dependencies, providers)));

describe("GetAvailableModels", () => {
  it.effect(
    "surfaces discovery failure without caching a partial list or failing auth warming",
    () =>
      Effect.gen(function* () {
        const kv = yield* KeyValueStore.KeyValueStore;
        const handler = yield* ModelRPC.accessHandler("GetAvailableModels");

        yield* kv.set("models::user", JSON.stringify([OLD_MODEL]));

        const result = yield* handler({ refresh: true }, Headers.empty).pipe(Effect.exit);
        expect(result).toEqual(
          Exit.fail(new GenericError({ message: "Failed to load provider models" })),
        );
        expect(yield* readAvailableModels("user")).toEqual(Option.some([OLD_MODEL]));

        expect(yield* refreshAvailableModels("user").pipe(Effect.exit)).toEqual(
          Exit.succeed(undefined),
        );
        expect(yield* readAvailableModels("user")).toEqual(Option.none());
      }).pipe(
        Effect.provide(
          ModelRPCLive.pipe(
            Layer.provideMerge(
              Layer.merge(
                dependencies,
                Layer.effect(
                  UserModelCredentials.UserModelCredentialsProvider,
                  Effect.gen(function* () {
                    const credentials = yield* UserModelCredentials.UserModelCredentialsProvider;

                    return {
                      ...credentials,
                      listModels: (provider: ModelDetails["provider"]) =>
                        provider === "OpenAICodex"
                          ? Effect.fail(
                              new UserModelCredentialsAdapterError({
                                cause: new UserModelCredentialsAdapterFailedToExecuteRequestCause({
                                  originalError: Option.none(),
                                }),
                              }),
                            )
                          : Effect.succeed([OLD_MODEL]),
                    };
                  }),
                ).pipe(Layer.provide(makeUserModelCredentialsTestLayer())),
              ),
            ),
          ),
        ),
        Effect.provideService(CurrentPaid, identity),
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
      ),
  );

  it.effect("accepts the encoded no-argument payload sent by existing clients", () =>
    Effect.gen(function* () {
      const kv = yield* KeyValueStore.KeyValueStore;
      const handler = yield* ModelRPC.accessHandler("GetAvailableModels");

      const request = ModelRPC.requests.get("GetAvailableModels");
      if (request?._tag !== "GetAvailableModels") {
        return yield* Effect.die("GetAvailableModels is not registered");
      }

      const previousRequest = Rpc.make("GetAvailableModels");
      const encoded = yield* Schema.encode(previousRequest.payloadSchema)(undefined);
      const payload = yield* Schema.decodeUnknown(request.payloadSchema)(encoded);

      yield* kv.set("models::user", JSON.stringify([OLD_MODEL]));

      const result = yield* handler(payload, Headers.empty);
      expect(result.models).toEqual([OLD_MODEL]);
    }).pipe(
      Effect.provide(handlers),
      Effect.provideService(CurrentPaid, identity),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    ),
  );

  it.effect("bypasses a stale cache after a provider change and updates subsequent reads", () =>
    Effect.gen(function* () {
      const kv = yield* KeyValueStore.KeyValueStore;
      const handler = yield* ModelRPC.accessHandler("GetAvailableModels");

      yield* kv.set("models::user", JSON.stringify([OLD_MODEL]));

      const cached = yield* handler({}, Headers.empty);
      expect(cached.models).toEqual([OLD_MODEL]);

      const refreshed = yield* handler({ refresh: true }, Headers.empty);
      expect(refreshed.models).toEqual([OLD_MODEL, CODEX_MODEL]);
      expect(refreshed.availableVendors.OpenAICodex).toBe(true);
      expect(yield* readAvailableModels("user")).toEqual(Option.some([OLD_MODEL, CODEX_MODEL]));
    }).pipe(
      Effect.provide(handlers),
      Effect.provideService(CurrentPaid, identity),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    ),
  );
});
