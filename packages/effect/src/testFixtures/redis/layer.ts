import { Layer } from "effect";
import { RedisClientTestLayer } from "./client";
import { RedisFixtureStateLayer, RedisTestLive } from "./state";

export const RedisTestLayer = Layer.merge(RedisTestLive, RedisClientTestLayer).pipe(
  Layer.provide(RedisFixtureStateLayer),
);
