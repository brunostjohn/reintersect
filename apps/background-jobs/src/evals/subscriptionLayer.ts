import { FetchHttpClient } from "@effect/platform";
import {
  LocalUserModelCredentialsLive,
  RedisClientService,
  RedisKeyValueStoreLayer,
} from "@reintersect/effect/services";
import { Layer } from "effect";

const RedisLayer = RedisClientService.Default;

export const EvalSubscriptionLive = Layer.mergeAll(
  RedisLayer,
  RedisKeyValueStoreLayer.pipe(Layer.provide(RedisLayer)),
  FetchHttpClient.layer,
  LocalUserModelCredentialsLive.pipe(Layer.provide(FetchHttpClient.layer)),
);
