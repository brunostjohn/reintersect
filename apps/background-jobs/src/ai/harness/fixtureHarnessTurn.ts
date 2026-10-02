import type { HarnessV1StreamPart } from "@ai-sdk/harness";
import { Array, Deferred, Effect, type Exit, Option, Ref, Schema } from "effect";
import {
  FIXTURE_ANSWER_RECEIVED,
  FIXTURE_PART_DELAY,
  FixtureStep,
  textParts,
} from "./fixtureHarnessSteps";

type Emit = (part: HarnessV1StreamPart) => void;

export class FixtureHarnessClosedError extends Schema.TaggedError<FixtureHarnessClosedError>()(
  "FixtureHarnessClosedError",
  { message: Schema.String },
) {}

export interface FixtureTurn {
  readonly steers: Ref.Ref<ReadonlyArray<string>>;
  readonly interjections: Ref.Ref<ReadonlyArray<HarnessV1StreamPart>>;
  readonly steered: Deferred.Deferred<void>;
  readonly answered: Deferred.Deferred<void>;
  readonly ended: Deferred.Deferred<void, FixtureHarnessClosedError>;
  readonly finished: Deferred.Deferred<void>;
}

export interface FixtureSessionState {
  readonly turns: Ref.Ref<number>;
  readonly active: Ref.Ref<Option.Option<FixtureTurn>>;
}

export interface RunFixtureTurnOptions {
  readonly steps: ReadonlyArray<FixtureStep>;
  readonly turn: FixtureTurn;
  readonly emit: Emit;
  readonly abortSignal: AbortSignal | undefined;
}

const withSteers = (text: string, steers: ReadonlyArray<string>) =>
  Array.isEmptyReadonlyArray(steers)
    ? text
    : `${Array.join(
        Array.map(steers, (steer) => `Got your note: ${steer}`),
        "\n",
      )}\n\n${text}`;

const emitPart = (emit: Emit) => (part: HarnessV1StreamPart) =>
  Effect.sleep(FIXTURE_PART_DELAY).pipe(Effect.zipRight(Effect.sync(() => emit(part))));

const abortedBy = (signal: AbortSignal) =>
  Effect.async<never, unknown>((resume) => {
    const onAbort = () =>
      resume(Effect.fail(signal.reason ?? new DOMException("Aborted", "AbortError")));

    if (signal.aborted) return onAbort();

    signal.addEventListener("abort", onAbort, { once: true });

    return Effect.sync(() => signal.removeEventListener("abort", onAbort));
  });

const runStep = (turn: FixtureTurn, emit: Emit) =>
  FixtureStep.$match({
    Emit: ({ part }) => emitPart(emit)(part),
    Text: ({ id, text }) =>
      Effect.gen(function* () {
        const interjections = yield* Ref.getAndSet(turn.interjections, []);
        const steers = yield* Ref.getAndSet(turn.steers, []);

        yield* Effect.forEach(
          [...interjections, ...textParts(id, withSteers(text, steers))],
          emitPart(emit),
          { discard: true },
        );
      }),
    Pause: ({ duration }) => Effect.sleep(duration),
    AwaitSteer: ({ timeout }) => Effect.race(Deferred.await(turn.steered), Effect.sleep(timeout)),
    AwaitAnswer: ({ toolCallId, toolName }) =>
      Deferred.await(turn.answered).pipe(
        Effect.zipRight(
          emitPart(emit)({
            type: "tool-result",
            toolCallId,
            toolName,
            result: FIXTURE_ANSWER_RECEIVED,
          }),
        ),
      ),
    Fail: ({ error }) =>
      Effect.sync(() => emit({ type: "error", error })).pipe(Effect.zipRight(Effect.fail(error))),
  });

export const runFixtureTurn = ({ steps, turn, emit, abortSignal }: RunFixtureTurnOptions) =>
  Effect.forEach(steps, runStep(turn, emit), { discard: true }).pipe(
    Effect.raceFirst(
      Option.match(Option.fromNullable(abortSignal), {
        onNone: () => Effect.never,
        onSome: abortedBy,
      }),
    ),
    Effect.raceFirst(Deferred.await(turn.ended)),
  );

export const openFixtureTurn = Effect.fn("fixtureHarness.openTurn")(function* (
  state: FixtureSessionState,
) {
  const turn = {
    steers: yield* Ref.make<ReadonlyArray<string>>([]),
    interjections: yield* Ref.make<ReadonlyArray<HarnessV1StreamPart>>([]),
    steered: yield* Deferred.make<void>(),
    answered: yield* Deferred.make<void>(),
    ended: yield* Deferred.make<void, FixtureHarnessClosedError>(),
    finished: yield* Deferred.make<void>(),
  };

  const number = yield* Ref.updateAndGet(state.turns, (turns) => turns + 1);
  yield* Ref.set(state.active, Option.some(turn));

  return { turn, number };
});

export const closeFixtureTurn = (state: FixtureSessionState, turn: FixtureTurn) =>
  Ref.update(
    state.active,
    Option.filter((active) => active !== turn),
  ).pipe(Effect.zipRight(Deferred.succeed(turn.finished, undefined)));

export const steerFixtureTurn = (turn: FixtureTurn, text: string) =>
  Ref.update(turn.steers, Array.append(text)).pipe(
    Effect.zipRight(Deferred.succeed(turn.steered, undefined)),
    Effect.asVoid,
  );

export const answerFixtureTurn = (turn: FixtureTurn) =>
  Deferred.succeed(turn.answered, undefined).pipe(Effect.asVoid);

export const interjectFixtureTurn = (state: FixtureSessionState, part: HarnessV1StreamPart) =>
  Ref.get(state.active).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.void,
        onSome: (turn) => Ref.update(turn.interjections, Array.append(part)),
      }),
    ),
  );

export const endFixtureTurn = (
  state: FixtureSessionState,
  outcome: Exit.Exit<void, FixtureHarnessClosedError>,
) =>
  Ref.get(state.active).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.void,
        onSome: (turn) =>
          Deferred.done(turn.ended, outcome).pipe(Effect.zipRight(Deferred.await(turn.finished))),
      }),
    ),
  );
