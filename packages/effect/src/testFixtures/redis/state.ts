import type { RedisFixtureState, RedisTestService } from "./types";
import { Array, Context, Effect, Layer, MutableList } from "effect";

export class RedisFixtureStateService extends Context.Tag(
  "@reintersect/effect/testFixtures/redis/RedisFixtureStateService",
)<RedisFixtureStateService, RedisFixtureState>() {}

export class RedisTest extends Context.Tag("@reintersect/effect/testFixtures/redis")<
  RedisTest,
  RedisTestService
>() {}

export const RedisFixtureStateLayer = Layer.sync(RedisFixtureStateService, () => ({
  expirations: new Map(),
  lists: new Map(),
  published: MutableList.empty(),
  sets: new Map(),
  store: new Map(),
  subscribers: new Map(),
  zsets: new Map(),
}));

export const RedisTestLive = Layer.effect(
  RedisTest,
  Effect.gen(function* () {
    const state = yield* RedisFixtureStateService;

    return {
      getExpirations: Effect.succeed(state.expirations),
      getLists: Effect.succeed(state.lists),
      getPublished: Effect.sync(() => Array.fromIterable(state.published)),
      getSets: Effect.succeed(state.sets),
      getStore: Effect.succeed(state.store),
      getZsets: Effect.succeed(state.zsets),
    } satisfies RedisTestService;
  }),
);
