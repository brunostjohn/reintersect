import { RateLimiter } from "@effect/experimental";
import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { NodeContext } from "@effect/platform-node";
import { ReintersectApiInvalidRequestError } from "@reintersect/api";
import {
  ReintersectAppDevAppsApi,
  ReintersectAppLogsApi,
  ReintersectCliApi,
} from "@reintersect/api/apps";
import { BRUNO_MEMBER_ID, BRUNO_USER_ID } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { ReintersectAppDevAppsApiLive } from "#apps/registry/devAppsApi";
import { ReintersectAppDeveloperMiddlewareLive } from "#apps/registry/developerMiddleware";
import { ReintersectAppLogsApiLive } from "#apps/registry/logsApi";
import { BetterAuthError } from "#errors/index";
import { BetterAuth } from "#services/index";
import { ReintersectCliApiLive } from "./deviceApi";

interface CliBetterAuthOptions {
  readonly created: Array<unknown>;
  readonly failCreate?: boolean;
}

interface JsonResponse {
  readonly status: number;
  readonly headers: Headers;
  readonly body: Record<string, unknown>;
}

export const ORIGIN = "http://backend.test";

export const MEMBER_KEY = "rei_member_key";

export const MINTED_KEY = "rei_minted_cli_key";

export const memoryRedis = (store: Map<string, string>) =>
  Layer.succeed(RedisClientService, {
    get: (key: string) => Effect.sync(() => store.get(key) ?? null),
    set: (key: string, value: string) => Effect.sync(() => void store.set(key, value)),
    setIfAbsent: (key: string, value: string) =>
      Effect.sync(() => {
        if (store.has(key)) return false;

        store.set(key, value);

        return true;
      }),
    delete: (key: string) => Effect.sync(() => (store.delete(key) ? 1 : 0)),
  } as never);

export const cliBetterAuth = ({ created, failCreate = false }: CliBetterAuthOptions) =>
  Layer.succeed(BetterAuth, {
    apiKey: {
      create: (body: unknown) =>
        failCreate
          ? Effect.fail(new BetterAuthError({ message: "No key", originalError: null }))
          : Effect.sync(() => {
              created.push(body);

              return { id: "apikey_cli", key: MINTED_KEY, expiresAt: null };
            }),
      verify: ({ key }: { readonly key: string }) =>
        Effect.succeed(
          key === MEMBER_KEY
            ? {
                valid: true,
                error: null,
                key: {
                  id: "apikey_member",
                  referenceId: BRUNO_USER_ID,
                  metadata: { access: "readWrite", memberId: BRUNO_MEMBER_ID },
                },
              }
            : { valid: false, error: { code: "INVALID_API_KEY", message: "Invalid" }, key: null },
        ),
    },
  } as never);

export const RateLimiterTestLayer = RateLimiter.layer.pipe(
  Layer.provide(RateLimiter.layerStoreMemory),
);

const CliTestApi = HttpApi.make("ReintersectAppApi")
  .add(ReintersectCliApi)
  .add(ReintersectAppDevAppsApi)
  .add(ReintersectAppLogsApi)
  .addError(ReintersectApiInvalidRequestError);

const CliHandlersLive = Layer.mergeAll(
  ReintersectCliApiLive,
  ReintersectAppDevAppsApiLive,
  ReintersectAppLogsApiLive,
).pipe(Layer.provideMerge(ReintersectAppDeveloperMiddlewareLive));

export const makeCliHttpClient = Effect.gen(function* () {
  const services = yield* Effect.context<Layer.Layer.Context<typeof CliHandlersLive>>();

  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    HttpLayerRouter.addHttpApi(CliTestApi).pipe(
      Layer.provide(CliHandlersLive),
      Layer.provide(
        Layer.mergeAll(Layer.succeedContext(services), HttpServer.layerContext, NodeContext.layer),
      ),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return (path: string, init: RequestInit = {}) =>
    Effect.promise(async (): Promise<JsonResponse> => {
      const response = await handler(new Request(`${ORIGIN}${path}`, init));

      const text = await response.text();

      return {
        status: response.status,
        headers: response.headers,
        body: text === "" ? {} : JSON.parse(text),
      };
    });
});

export const jsonRequest = (method: string, body: unknown, token?: string): RequestInit => ({
  method,
  headers: {
    "content-type": "application/json",
    ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
  },
  body: JSON.stringify(body),
});
