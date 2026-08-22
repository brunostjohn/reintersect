import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, BRUNO_USER_ID, REINTERSECT_ORG_ID } from "@reintersect/database";
import { defer } from "@reintersect/effect/utils";
import { Deferred, Effect, Fiber, Option, Schema } from "effect";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { defineServerEffectMutator } from "./server";

describe("ServerZero", () => {
  it.effect("waits only for the current test mutation's deferred effects", () =>
    Effect.gen(function* () {
      const firstStarted = yield* Deferred.make<void>();
      const secondStarted = yield* Deferred.make<void>();
      const releaseFirst = yield* Deferred.make<void>();
      const releaseSecond = yield* Deferred.make<void>();

      const started = { first: firstStarted, second: secondStarted };
      const releases = { first: releaseFirst, second: releaseSecond };

      const mutator = defineServerEffectMutator(
        Schema.Struct({ key: Schema.Literal("first", "second") }),
        Effect.fn("ServerZero.test.defer")(function* ({ args: { key } }) {
          yield* defer(
            Deferred.succeed(started[key], undefined).pipe(
              Effect.andThen(Deferred.await(releases[key])),
            ),
          );
        }),
      );
      const ctx = {
        memberId: BRUNO_MEMBER_ID,
        orgId: REINTERSECT_ORG_ID,
        userId: BRUNO_USER_ID,
      };

      const firstFiber = yield* runMutator(mutator, {
        args: { key: "first" },
        ctx,
      }).pipe(Effect.fork);
      yield* Deferred.await(firstStarted);

      const secondFiber = yield* runMutator(mutator, {
        args: { key: "second" },
        ctx,
      }).pipe(Effect.fork);
      yield* Deferred.await(secondStarted);

      yield* Deferred.succeed(releaseFirst, undefined);
      yield* Fiber.join(firstFiber);

      expect(Option.isNone(yield* Fiber.poll(secondFiber))).toBe(true);

      yield* Deferred.succeed(releaseSecond, undefined);
      yield* Fiber.join(secondFiber);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: false }))),
  );
});
