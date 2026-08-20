import { describe, expect, it } from "@effect/vitest";
import { FeatureFlagsService } from "@reintersect/effect/services";
import { Effect, Exit, Layer, Ref } from "effect";
import { ensureZeroPushAllowed, ensureZeroQueriesAllowed } from "#agentsFeature";

const IDENTITY = { userId: "user_1", orgId: "org_1" };

const makeFeatureFlags = (enabled: boolean) =>
  Effect.gen(function* () {
    const consulted = yield* Ref.make(0);

    const layer = Layer.succeed(FeatureFlagsService, {
      _tag: "@reintersect/effect/featureFlags/FeatureFlagsService",
      isEnabled: () => Ref.update(consulted, (count) => count + 1).pipe(Effect.as(enabled)),
    } as unknown as FeatureFlagsService);

    return { consulted, layer };
  });

const pushBody = (...names: string[]) => ({
  clientGroupID: "cg_1",
  pushVersion: 1,
  requestID: "req_1",
  timestamp: 0,
  mutations: names.map((name, index) => ({
    type: "custom",
    id: index,
    clientID: "client_1",
    name,
    args: [{}],
    timestamp: 0,
  })),
});

const queriesBody = (...names: string[]) =>
  names.map((name, index) => ({ id: `q_${index}`, name, args: [] }));

describe("ensureZeroPushAllowed", () => {
  it.effect(
    "lets a push through without consulting the flag when no ai.* mutation is present",
    () =>
      Effect.gen(function* () {
        const { consulted, layer } = yield* makeFeatureFlags(false);

        yield* ensureZeroPushAllowed(pushBody("post.create", "team.rename"), IDENTITY).pipe(
          Effect.provide(layer),
        );

        expect(yield* Ref.get(consulted)).toBe(0);
      }),
  );

  it.effect("rejects a push carrying an ai.* mutation when the flag is off", () =>
    Effect.gen(function* () {
      const { layer } = yield* makeFeatureFlags(false);

      const exit = yield* ensureZeroPushAllowed(
        pushBody("post.create", "ai.startGeneration"),
        IDENTITY,
      ).pipe(Effect.provide(layer), Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
    }),
  );

  it.effect("allows a push carrying an ai.* mutation when the flag is on", () =>
    Effect.gen(function* () {
      const { consulted, layer } = yield* makeFeatureFlags(true);

      yield* ensureZeroPushAllowed(pushBody("ai.createConversation"), IDENTITY).pipe(
        Effect.provide(layer),
      );

      expect(yield* Ref.get(consulted)).toBe(1);
    }),
  );

  it.effect("does not treat a lookalike namespace as an agents mutation", () =>
    Effect.gen(function* () {
      const { consulted, layer } = yield* makeFeatureFlags(false);

      yield* ensureZeroPushAllowed(pushBody("airline.book", "aiden.rename"), IDENTITY).pipe(
        Effect.provide(layer),
      );

      expect(yield* Ref.get(consulted)).toBe(0);
    }),
  );

  it.effect("gates a body it cannot decode behind the agents flag", () =>
    Effect.gen(function* () {
      const { consulted, layer } = yield* makeFeatureFlags(false);

      const exit = yield* ensureZeroPushAllowed({ nonsense: true }, IDENTITY).pipe(
        Effect.provide(layer),
        Effect.exit,
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(yield* Ref.get(consulted)).toBe(1);
    }),
  );
});

describe("ensureZeroQueriesAllowed", () => {
  it.effect("lets non-agents queries through without consulting the flag", () =>
    Effect.gen(function* () {
      const { consulted, layer } = yield* makeFeatureFlags(false);

      yield* ensureZeroQueriesAllowed(queriesBody("posts.feed"), IDENTITY).pipe(
        Effect.provide(layer),
      );

      expect(yield* Ref.get(consulted)).toBe(0);
    }),
  );

  it.effect("rejects an ai.* query when the flag is off", () =>
    Effect.gen(function* () {
      const { layer } = yield* makeFeatureFlags(false);

      const exit = yield* ensureZeroQueriesAllowed(
        queriesBody("posts.feed", "ai.conversations"),
        IDENTITY,
      ).pipe(Effect.provide(layer), Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
    }),
  );

  it.effect("allows an ai.* query when the flag is on", () =>
    Effect.gen(function* () {
      const { consulted, layer } = yield* makeFeatureFlags(true);

      yield* ensureZeroQueriesAllowed(queriesBody("ai.conversations"), IDENTITY).pipe(
        Effect.provide(layer),
      );

      expect(yield* Ref.get(consulted)).toBe(1);
    }),
  );

  it.effect("gates a body it cannot decode behind the agents flag", () =>
    Effect.gen(function* () {
      const { consulted, layer } = yield* makeFeatureFlags(false);

      const exit = yield* ensureZeroQueriesAllowed({ nonsense: true }, IDENTITY).pipe(
        Effect.provide(layer),
        Effect.exit,
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(yield* Ref.get(consulted)).toBe(1);
    }),
  );
});
