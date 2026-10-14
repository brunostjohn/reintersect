import type { PromiseGateJevState, PromiseKeyJevState } from "#dmExtras/promises/jevState";
import { describe, expect, it } from "@effect/vitest";
import {
  TypeSafeOverloadedCause,
  TypeSafeRequestError,
  TypeSafeUnauthorizedCause,
  TypeSafeUnavailableError,
} from "@reintersect/effect/errors";
import { TypeSafe } from "@reintersect/effect/services";
import { Effect, Exit, Fiber, Layer, Ref, TestClock } from "effect";
import { askJevAboutLine, askJevAboutPromise, PromiseJevError } from "#dmExtras/promises/jev";
import {
  acceptsPromise,
  gatesAsChange,
  gatesAsCommitment,
  PROMISE_GATE_THRESHOLDS,
  PROMISE_KEY_THRESHOLDS,
} from "#dmExtras/promises/jevQuestions";

const KEY_STATE: PromiseKeyJevState = {
  where: "a direct conversation between two people",
  line: { author: "Kai", text: "I'll send the deck tonight" },
  before: [{ author: "Ada", text: "can you send me the launch deck?" }],
  after: null,
  promise: { text: "Send the launch deck", due: "Tue 2026-10-13 17:00", made_to: ["Ada"] },
};

const GATE_STATE: PromiseGateJevState = {
  where: "a team chat",
  line: { author: "Kai", text: "Tuesday works better" },
  before: [{ author: "Ada", text: "is the deck still on for Friday?" }],
  open_promises: [
    {
      whose: "author",
      by: "Kai",
      made_to: ["Ada"],
      text: "Send the launch deck",
      due: "Fri 2026-10-16 17:00",
    },
  ],
};

const yes = (noul: number) => ({ type: "noul", noul });

const keyAnswers = (conditional: number) => ({
  commits: yes(0.93),
  conditional: yes(conditional),
  playful: yes(0.04),
  aside: yes(0.02),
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
            usage: { input_tokens: 180, output_tokens: 4 },
          })),
        ) as never,
    }),
  );

const askAboutPromise = askJevAboutPromise({
  state: KEY_STATE,
  model: "jev-test",
  thresholds: PROMISE_KEY_THRESHOLDS,
});

const askWith = (answer: (call: number) => Effect.Effect<unknown, JevFailure>) =>
  Effect.gen(function* () {
    const calls = yield* Ref.make(0);

    const exit = yield* askAboutPromise.pipe(
      Effect.provide(scriptedJev(calls, answer)),
      Effect.exit,
    );

    return { exit, calls: yield* Ref.get(calls) };
  });

describe("askJevAboutPromise", () => {
  it.effect("accepts a promise when every signal clears its threshold", () =>
    Effect.gen(function* () {
      const { exit } = yield* askWith(() => Effect.succeed(keyAnswers(0.1)));

      expect(
        Exit.map(exit, ({ answers, accepted, model, inputTokens }) => ({
          answers,
          accepted,
          model,
          inputTokens,
        })),
      ).toEqual(
        Exit.succeed({
          answers: { commits: 0.93, conditional: 0.1, playful: 0.04, aside: 0.02 },
          accepted: true,
          model: "jev-test",
          inputTokens: 180,
        }),
      );
    }),
  );

  it.effect("rejects an offer that still waits on its condition", () =>
    Effect.gen(function* () {
      const { exit } = yield* askWith(() => Effect.succeed(keyAnswers(0.88)));

      expect(Exit.map(exit, ({ accepted }) => accepted)).toEqual(Exit.succeed(false));
    }),
  );

  it.effect("fails as failed when an answer does not decode", () =>
    Effect.gen(function* () {
      const { exit } = yield* askWith(() =>
        Effect.succeed({ ...keyAnswers(0.1), aside: { type: "noul" } }),
      );

      expect(exit).toEqual(
        Exit.fail(new PromiseJevError({ outcome: "failed", reason: "InvalidJevAnswer" })),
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
          new PromiseJevError({ outcome: "unavailable", reason: "TypeSafeUnavailableError" }),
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
        Exit.fail(new PromiseJevError({ outcome: "failed", reason: "TypeSafeUnauthorizedCause" })),
      );
      expect(calls).toBe(1);
    }),
  );

  it.scoped("retries an overloaded Jev", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make(0);

      const fiber = yield* askAboutPromise.pipe(
        Effect.provide(
          scriptedJev(calls, (call) =>
            call === 1
              ? Effect.fail(
                  new TypeSafeRequestError({
                    message: "overloaded",
                    cause: new TypeSafeOverloadedCause(),
                  }),
                )
              : Effect.succeed(keyAnswers(0.1)),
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

describe("askJevAboutLine", () => {
  it.effect("returns the three gate signals as probabilities", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make(0);

      const answered = yield* askJevAboutLine({ state: GATE_STATE, model: "jev-test" }).pipe(
        Effect.provide(
          scriptedJev(calls, () =>
            Effect.succeed({ commits: yes(0.08), changes: yes(0.91), done: yes(0.05) }),
          ),
        ),
      );

      expect(answered.answers).toEqual({ commits: 0.08, changes: 0.91, done: 0.05 });
      expect(answered.inputTokens).toBe(180);
    }),
  );
});

describe("promise Jev thresholds", () => {
  const key = { commits: 0.9, conditional: 0.1, playful: 0.1, aside: 0.1 };
  const gate = { commits: 0.1, changes: 0.2, done: 0.9 };

  it("turns a promise down on any one signal", () => {
    expect(acceptsPromise(key, PROMISE_KEY_THRESHOLDS)).toBe(true);
    expect(acceptsPromise({ ...key, commits: 0.4 }, PROMISE_KEY_THRESHOLDS)).toBe(false);
    expect(acceptsPromise({ ...key, playful: 0.6 }, PROMISE_KEY_THRESHOLDS)).toBe(false);
    expect(acceptsPromise({ ...key, aside: 0.6 }, PROMISE_KEY_THRESHOLDS)).toBe(false);
  });

  it("counts a done line as a change only when the done threshold is set", () => {
    expect(gatesAsCommitment(gate, PROMISE_GATE_THRESHOLDS)).toBe(false);
    expect(gatesAsChange(gate, PROMISE_GATE_THRESHOLDS)).toBe(false);
    expect(gatesAsChange(gate, { ...PROMISE_GATE_THRESHOLDS, doneMin: 0.5 })).toBe(true);
    expect(gatesAsChange({ ...gate, changes: 0.7 }, PROMISE_GATE_THRESHOLDS)).toBe(true);
  });
});
