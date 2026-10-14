import type { AgreedJevState } from "#circleChat/agreed/state";
import { describe, expect, it } from "@effect/vitest";
import {
  TypeSafeOverloadedCause,
  TypeSafeRequestError,
  TypeSafeUnauthorizedCause,
  TypeSafeUnavailableError,
} from "@reintersect/effect/errors";
import { TypeSafe } from "@reintersect/effect/services";
import { Effect, Exit, Fiber, Layer, Option, Ref, TestClock } from "effect";
import { AgreedJevError, askJevAboutAgreement } from "#circleChat/agreed/jev";
import { AGREED_JEV_THRESHOLDS } from "#circleChat/agreed/questions";
import { gateOnSecondKey } from "#circleChat/agreed/secondKey";

const STATE: AgreedJevState = {
  proposal: {
    author: "Wren",
    text: "let's ship the widget on tuesday",
    in_reply_to: null,
    reactions: [],
  },
  backing: { messages: [1], reactions: [] },
  after: [{ position: 1, author: "Oskar", text: "👍", reply_to: "proposal", reactions: [] }],
};

const answers = (proposal: number) => ({
  agreed: { type: "noul", noul: 0.94 },
  proposal: { type: "noul", noul: proposal },
  pushback: { type: "noul", noul: 0.03 },
});

type JevFailure = TypeSafeRequestError | TypeSafeUnavailableError;

const scriptedJev = (
  calls: Ref.Ref<number>,
  answer: (call: number) => Effect.Effect<unknown, JevFailure>,
) =>
  Layer.succeed(
    TypeSafe,
    TypeSafe.make({
      isConfigured: true,
      systemOne: () =>
        Ref.updateAndGet(calls, (count) => count + 1).pipe(
          Effect.flatMap(answer),
          Effect.map((answered) => ({
            model: "jev-test",
            answers: answered,
            usage: { input_tokens: 140, output_tokens: 3 },
          })),
        ) as never,
    }),
  );

const ask = askJevAboutAgreement({
  state: STATE,
  model: "jev-test",
  thresholds: AGREED_JEV_THRESHOLDS,
});

const askWith = (answer: (call: number) => Effect.Effect<unknown, JevFailure>) =>
  Effect.gen(function* () {
    const calls = yield* Ref.make(0);

    const exit = yield* ask.pipe(Effect.provide(scriptedJev(calls, answer)), Effect.exit);

    return { exit, calls: yield* Ref.get(calls) };
  });

describe("askJevAboutAgreement", () => {
  it.effect("accepts when every signal clears its threshold", () =>
    Effect.gen(function* () {
      const { exit } = yield* askWith(() => Effect.succeed(answers(0.9)));

      expect(
        Exit.map(exit, ({ answers: answered, accepted, model, inputTokens }) => ({
          answers: answered,
          accepted,
          model,
          inputTokens,
        })),
      ).toEqual(
        Exit.succeed({
          answers: { agreed: 0.94, proposal: 0.9, pushback: 0.03 },
          accepted: true,
          model: "jev-test",
          inputTokens: 140,
        }),
      );
    }),
  );

  it.effect("rejects an agreement word on something that proposes nothing", () =>
    Effect.gen(function* () {
      const { exit } = yield* askWith(() => Effect.succeed(answers(0.07)));

      expect(Exit.map(exit, ({ accepted }) => accepted)).toEqual(Exit.succeed(false));
    }),
  );

  it.effect("fails as failed when an answer does not decode", () =>
    Effect.gen(function* () {
      const { exit } = yield* askWith(() =>
        Effect.succeed({ ...answers(0.9), pushback: { type: "noul" } }),
      );

      expect(exit).toEqual(
        Exit.fail(new AgreedJevError({ outcome: "failed", reason: "InvalidJevAnswer" })),
      );
    }),
  );

  it.effect("fails as unavailable at once when TypeSafe isn't configured", () =>
    Effect.gen(function* () {
      const { exit, calls } = yield* askWith(() =>
        Effect.fail(new TypeSafeUnavailableError({ message: "not configured" })),
      );

      expect(exit).toEqual(
        Exit.fail(
          new AgreedJevError({ outcome: "unavailable", reason: "TypeSafeUnavailableError" }),
        ),
      );
      expect(calls).toBe(1);
    }),
  );

  it.effect("does not retry a rejected key", () =>
    Effect.gen(function* () {
      const { exit, calls } = yield* askWith(() =>
        Effect.fail(
          new TypeSafeRequestError({
            message: "unauthorized",
            cause: new TypeSafeUnauthorizedCause(),
          }),
        ),
      );

      expect(exit).toEqual(
        Exit.fail(new AgreedJevError({ outcome: "failed", reason: "TypeSafeUnauthorizedCause" })),
      );
      expect(calls).toBe(1);
    }),
  );

  it.scoped("retries an overloaded Jev", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make(0);

      const fiber = yield* ask.pipe(
        Effect.provide(
          scriptedJev(calls, (call) =>
            call === 1
              ? Effect.fail(
                  new TypeSafeRequestError({
                    message: "overloaded",
                    cause: new TypeSafeOverloadedCause(),
                  }),
                )
              : Effect.succeed(answers(0.9)),
          ),
        ),
        Effect.fork,
      );

      yield* TestClock.adjust("10 seconds");

      const verdict = yield* Fiber.join(fiber);

      expect(verdict.accepted).toBe(true);
      expect(yield* Ref.get(calls)).toBe(2);
    }),
  );
});

describe("gateOnSecondKey", () => {
  const verdict = Option.some({
    agreed: true,
    statement: "Ship the widget on Tuesday",
    evidenceMessageIds: ["m1", "m2"],
    confidence: 0.95,
  });

  it("keeps the agreement and the settled answer only when Jev passed", () => {
    expect(
      gateOnSecondKey({ agreement: Option.some("a"), verdict, passed: Option.some(true) }),
    ).toEqual({ agreement: Option.some("a"), verdict });
    expect(
      gateOnSecondKey({ agreement: Option.some("a"), verdict, passed: Option.some(false) }),
    ).toEqual({ agreement: Option.none(), verdict: Option.none() });
  });

  it("fails closed when an agreement has no Jev answer at all", () => {
    expect(
      gateOnSecondKey({ agreement: Option.some("a"), verdict, passed: Option.none() }),
    ).toEqual({ agreement: Option.none(), verdict: Option.none() });
  });

  it("leaves a settled answer with no agreement untouched", () => {
    expect(gateOnSecondKey({ agreement: Option.none(), verdict, passed: Option.none() })).toEqual({
      agreement: Option.none(),
      verdict,
    });
  });
});
