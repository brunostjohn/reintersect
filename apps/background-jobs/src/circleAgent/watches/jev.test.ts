import { describe, expect, it } from "@effect/vitest";
import {
  TypeSafeOverloadedCause,
  TypeSafeRequestError,
  TypeSafeUnauthorizedCause,
} from "@reintersect/effect/errors";
import { TypeSafe } from "@reintersect/effect/services";
import { RedisTestLayer } from "@reintersect/effect/test";
import { ConfigProvider, Effect, Layer, Option, Ref } from "effect";
import { jevCallAllowed } from "#circleChat/proactive/spend";
import { TypeSafeUnconfiguredTestLayer } from "#testFixtures/typeSafe";
import { judgeWatchConversation } from "./jev.ts";
import { WATCH_FIXTURE_VERDICT_ENV } from "./questions.ts";
import { watchJevState } from "./state.ts";

const ORGANIZATION_ID = "org-watch";

const STATE = watchJevState({
  watch: {
    topic: "Pricing changes",
    description: "Anyone discussing a change to our plan prices",
    terms: ["pricing", "tiers"],
  },
  conversation: {
    title: "Should Pro go to $25?",
    messages: ["I think Pro is underpriced", "Let's test $25 with new signups"],
  },
});

const scriptedJev = (calls: Ref.Ref<number>, score: number) =>
  Layer.succeed(
    TypeSafe,
    TypeSafe.make({
      isConfigured: true,
      systemOne: () =>
        Ref.update(calls, (count) => count + 1).pipe(
          Effect.as({
            model: "jev-test",
            answers: { about: { type: "noul", noul: score } },
            usage: { input_tokens: 120, output_tokens: 2 },
          }),
        ) as never,
    }),
  );

const failingJev = Layer.succeed(
  TypeSafe,
  TypeSafe.make({
    isConfigured: true,
    systemOne: () =>
      Effect.fail(
        new TypeSafeRequestError({
          message: "The TypeSafe System One request failed",
          cause: new TypeSafeUnauthorizedCause(),
        }),
      ) as never,
  }),
);

const overloadedOnceJev = (calls: Ref.Ref<number>) =>
  Layer.succeed(
    TypeSafe,
    TypeSafe.make({
      isConfigured: true,
      systemOne: () =>
        Ref.updateAndGet(calls, (count) => count + 1).pipe(
          Effect.flatMap((call) =>
            call === 1
              ? Effect.fail(
                  new TypeSafeRequestError({
                    message: "overloaded",
                    cause: new TypeSafeOverloadedCause(),
                  }),
                )
              : Effect.succeed({
                  model: "jev-test",
                  answers: { about: { type: "noul", noul: 0.82 } },
                  usage: { input_tokens: 120, output_tokens: 2 },
                }),
          ),
        ) as never,
    }),
  );

const withConfig = (entries: ReadonlyArray<readonly [string, string]>) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map(entries)));

describe("judgeWatchConversation", () => {
  it.effect("matches when Jev's answer clears the threshold", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make(0);

      const judgement = yield* judgeWatchConversation({
        organizationId: ORGANIZATION_ID,
        state: STATE,
      }).pipe(Effect.provide(Layer.merge(scriptedJev(calls, 0.82), RedisTestLayer)));

      expect(judgement).toStrictEqual({ verdict: "match", jevScore: Option.some(0.82) });
      expect(yield* Ref.get(calls)).toBe(1);
    }),
  );

  it.effect("records no match below the threshold", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make(0);

      const judgement = yield* judgeWatchConversation({
        organizationId: ORGANIZATION_ID,
        state: STATE,
      }).pipe(Effect.provide(Layer.merge(scriptedJev(calls, 0.41), RedisTestLayer)));

      expect(judgement).toStrictEqual({ verdict: "noMatch", jevScore: Option.some(0.41) });
    }),
  );

  it.effect("fails closed when TypeSafe isn't configured", () =>
    Effect.gen(function* () {
      const judgement = yield* judgeWatchConversation({
        organizationId: ORGANIZATION_ID,
        state: STATE,
      }).pipe(Effect.provide(Layer.merge(TypeSafeUnconfiguredTestLayer, RedisTestLayer)));

      expect(judgement).toStrictEqual({ verdict: "unavailable", jevScore: Option.none() });
    }),
  );

  it.effect("fails closed when Jev rejects the request", () =>
    Effect.gen(function* () {
      const judgement = yield* judgeWatchConversation({
        organizationId: ORGANIZATION_ID,
        state: STATE,
      }).pipe(Effect.provide(Layer.merge(failingJev, RedisTestLayer)));

      expect(judgement).toStrictEqual({ verdict: "unavailable", jevScore: Option.none() });
    }),
  );

  it.live("counts every Jev attempt, retries included, toward the workspace's daily calls", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make(0);

      const judgement = yield* judgeWatchConversation({
        organizationId: ORGANIZATION_ID,
        state: STATE,
      }).pipe(Effect.provide(overloadedOnceJev(calls)));
      const allowedUnder = (cap: string) =>
        jevCallAllowed(ORGANIZATION_ID).pipe(withConfig([["AMBIENT_JEV_DAILY_CALLS_CAP", cap]]));

      expect(judgement).toStrictEqual({ verdict: "match", jevScore: Option.some(0.82) });
      expect(yield* Ref.get(calls)).toBe(2);
      expect(yield* allowedUnder("2")).toBe(false);
      expect(yield* allowedUnder("3")).toBe(true);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("honours the fixture verdict on the local dev stage", () =>
    Effect.gen(function* () {
      const judgement = yield* judgeWatchConversation({
        organizationId: ORGANIZATION_ID,
        state: STATE,
      }).pipe(
        withConfig([
          [WATCH_FIXTURE_VERDICT_ENV, "match"],
          ["APP_STAGE", "local-dev"],
        ]),
        Effect.provide(Layer.merge(TypeSafeUnconfiguredTestLayer, RedisTestLayer)),
      );

      expect(judgement).toStrictEqual({ verdict: "match", jevScore: Option.none() });
    }),
  );

  it.effect("ignores the fixture verdict on any other stage", () =>
    Effect.gen(function* () {
      const judgement = yield* judgeWatchConversation({
        organizationId: ORGANIZATION_ID,
        state: STATE,
      }).pipe(
        withConfig([
          [WATCH_FIXTURE_VERDICT_ENV, "match"],
          ["APP_STAGE", "production"],
        ]),
        Effect.provide(Layer.merge(TypeSafeUnconfiguredTestLayer, RedisTestLayer)),
      );

      expect(judgement).toStrictEqual({ verdict: "unavailable", jevScore: Option.none() });
    }),
  );
});
