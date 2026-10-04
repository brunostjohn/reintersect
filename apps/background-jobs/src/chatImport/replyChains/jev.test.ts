import type { ReplyChainState } from "#chatImport/replyChains/state";
import { describe, expect, it } from "@effect/vitest";
import {
  TypeSafeOverloadedCause,
  TypeSafeRequestError,
  TypeSafeUnavailableError,
} from "@reintersect/effect/errors";
import { TypeSafe } from "@reintersect/effect/services";
import { Effect, Exit, Fiber, Layer, RateLimiter, Ref, TestClock } from "effect";
import { askJevAboutChain, ReplyChainJevError } from "#chatImport/replyChains/jev";
import { REPLY_CHAIN_THRESHOLDS } from "#chatImport/replyChains/questions";

const STATE: ReplyChainState = {
  channel: { name: "help", kind: "text channel", category: null },
  messages: [{ position: 1, author: "Ada", text: "How do I rotate the key?", reply_to: null }],
};

const ANSWERS = {
  conversation: { type: "noul", noul: 0.9 },
  smallTalk: { type: "noul", noul: 0.1 },
  substance: { type: "score", score: 3, confidence: 1, legend: {}, probabilities: {} },
};

const scriptedJev = (
  calls: Ref.Ref<number>,
  answer: (call: number) => Effect.Effect<unknown, TypeSafeRequestError | TypeSafeUnavailableError>,
) =>
  Layer.succeed(
    TypeSafe,
    TypeSafe.make({
      isConfigured: true,
      systemOne: () =>
        Ref.updateAndGet(calls, (count) => count + 1).pipe(
          Effect.flatMap(answer),
          Effect.map((answers) => ({
            model: "jev-test",
            answers,
            usage: { input_tokens: 80, output_tokens: 4 },
          })),
        ) as never,
    }),
  );

const ask = Effect.gen(function* () {
  const limit = yield* RateLimiter.make({ limit: 10, interval: "1 second" });

  return yield* askJevAboutChain({
    state: STATE,
    model: "jev-test",
    thresholds: REPLY_CHAIN_THRESHOLDS,
    limit,
  });
});

describe("askJevAboutChain", () => {
  it.scoped("decodes the answers and applies the thresholds", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make(0);

      const verdict = yield* ask.pipe(
        Effect.provide(scriptedJev(calls, () => Effect.succeed(ANSWERS))),
      );

      expect(verdict).toMatchObject({
        answers: { conversation: 0.9, smallTalk: 0.1, substance: 1 },
        accepted: true,
        model: "jev-test",
        inputTokens: 80,
      });
    }),
  );

  it.scoped("fails with InvalidJevAnswer when an answer does not decode", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make(0);

      const exit = yield* ask.pipe(
        Effect.provide(
          scriptedJev(calls, () => Effect.succeed({ ...ANSWERS, substance: { type: "score" } })),
        ),
        Effect.exit,
      );

      expect(exit).toEqual(Exit.fail(new ReplyChainJevError({ reason: "InvalidJevAnswer" })));
    }),
  );

  it.scoped("retries an overloaded Jev and stops at once when Jev is unavailable", () =>
    Effect.gen(function* () {
      const retried = yield* Ref.make(0);
      const unavailable = yield* Ref.make(0);

      const fiber = yield* ask.pipe(
        Effect.provide(
          scriptedJev(retried, (call) =>
            call === 1
              ? Effect.fail(
                  new TypeSafeRequestError({
                    message: "overloaded",
                    cause: new TypeSafeOverloadedCause(),
                  }),
                )
              : Effect.succeed(ANSWERS),
          ),
        ),
        Effect.fork,
      );

      yield* TestClock.adjust("10 seconds");

      const verdict = yield* Fiber.join(fiber);
      const failed = yield* ask.pipe(
        Effect.provide(
          scriptedJev(unavailable, () =>
            Effect.fail(new TypeSafeUnavailableError({ message: "not configured" })),
          ),
        ),
        Effect.exit,
      );

      expect(verdict.accepted).toBe(true);
      expect(yield* Ref.get(retried)).toBe(2);
      expect(failed).toEqual(
        Exit.fail(new ReplyChainJevError({ reason: "TypeSafeUnavailableError" })),
      );
      expect(yield* Ref.get(unavailable)).toBe(1);
    }),
  );
});
