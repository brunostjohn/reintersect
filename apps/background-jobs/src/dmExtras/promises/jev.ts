import type { TypeSafeRequestError, TypeSafeUnavailableError } from "@reintersect/effect/errors";
import type { EntryType, Questions } from "@reintersect/effect/services";
import type { PromiseKeyThresholds } from "./jevQuestions.ts";
import type { PromiseGateJevState, PromiseKeyJevState } from "./jevState.ts";
import { isRetryableTypeSafeError } from "@reintersect/effect/errors";
import { TypeSafe } from "@reintersect/effect/services";
import { Clock, Duration, Effect, Option, Schedule, Schema } from "effect";
import { acceptsPromise, PROMISE_GATE_QUESTIONS, PROMISE_KEY_QUESTIONS } from "./jevQuestions.ts";

export const INVALID_PROMISE_JEV_ANSWER = "InvalidJevAnswer";

export class PromiseJevError extends Schema.TaggedError<PromiseJevError>()("PromiseJevError", {
  outcome: Schema.Literal("unavailable", "failed"),
  reason: Schema.String,
}) {}

const JEV_RETRY_LIMIT = 5;

const Yes = Schema.Struct({ noul: Schema.Number.pipe(Schema.between(0, 1)) });

const KeyAnswersSchema = Schema.Struct({
  commits: Yes,
  conditional: Yes,
  playful: Yes,
  aside: Yes,
});

const GateAnswersSchema = Schema.Struct({ commits: Yes, changes: Yes, done: Yes });

type JevFailure = TypeSafeRequestError | TypeSafeUnavailableError;

const retryAfterMs = (error: JevFailure) =>
  error._tag === "TypeSafeRequestError" && error.cause._tag === "TypeSafeRateLimitedCause"
    ? error.cause.retryAfterMs
    : Option.none<number>();

const failureOf = (error: JevFailure) =>
  error._tag === "TypeSafeRequestError"
    ? new PromiseJevError({ outcome: "failed", reason: error.cause._tag })
    : new PromiseJevError({ outcome: "unavailable", reason: error._tag });

const jevBackoff = Schedule.exponential("500 millis").pipe(
  Schedule.union(Schedule.spaced("5 seconds")),
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(JEV_RETRY_LIMIT)),
  Schedule.whileInput(isRetryableTypeSafeError),
);

const jevRetry = Schedule.identity<JevFailure>().pipe(
  Schedule.intersect(jevBackoff),
  Schedule.modifyDelay(([error], delay) =>
    Option.match(retryAfterMs(error), {
      onNone: () => delay,
      onSome: (millis) => Duration.max(delay, Duration.millis(millis)),
    }),
  ),
);

interface AskOptions<A, I> {
  readonly state: EntryType;
  readonly questions: Questions;
  readonly schema: Schema.Schema<A, I>;
  readonly model: string;
}

const askJev = <A, I>({ state, questions, schema, model }: AskOptions<A, I>) =>
  Effect.gen(function* () {
    const typeSafe = yield* TypeSafe;

    const startedAt = yield* Clock.currentTimeMillis;
    const result = yield* typeSafe
      .systemOne({ model, state, questions })
      .pipe(Effect.retry(jevRetry), Effect.mapError(failureOf));
    const finishedAt = yield* Clock.currentTimeMillis;

    const decoded = yield* Schema.decodeUnknown(schema)(result.answers).pipe(
      Effect.mapError(
        () => new PromiseJevError({ outcome: "failed", reason: INVALID_PROMISE_JEV_ANSWER }),
      ),
    );

    return {
      decoded,
      model: result.model,
      inputTokens: result.usage.input_tokens,
      latencyMs: finishedAt - startedAt,
    };
  });

export interface AskJevAboutPromiseOptions {
  readonly state: PromiseKeyJevState;
  readonly model: string;
  readonly thresholds: PromiseKeyThresholds;
}

export const askJevAboutPromise = Effect.fn("dmExtras.promises.jev.promise")(function* ({
  state,
  model,
  thresholds,
}: AskJevAboutPromiseOptions) {
  const { decoded, ...usage } = yield* askJev({
    state,
    questions: PROMISE_KEY_QUESTIONS,
    schema: KeyAnswersSchema,
    model,
  });
  const answers = {
    commits: decoded.commits.noul,
    conditional: decoded.conditional.noul,
    playful: decoded.playful.noul,
    aside: decoded.aside.noul,
  };

  yield* Effect.annotateCurrentSpan({
    "dm_extras.promise_jev.commits": answers.commits,
    "dm_extras.promise_jev.conditional": answers.conditional,
    "dm_extras.promise_jev.playful": answers.playful,
    "dm_extras.promise_jev.aside": answers.aside,
  });

  return { answers, accepted: acceptsPromise(answers, thresholds), ...usage };
});

export interface AskJevAboutLineOptions {
  readonly state: PromiseGateJevState;
  readonly model: string;
}

export const askJevAboutLine = Effect.fn("dmExtras.promises.jev.line")(function* ({
  state,
  model,
}: AskJevAboutLineOptions) {
  const { decoded, ...usage } = yield* askJev({
    state,
    questions: PROMISE_GATE_QUESTIONS,
    schema: GateAnswersSchema,
    model,
  });
  const answers = {
    commits: decoded.commits.noul,
    changes: decoded.changes.noul,
    done: decoded.done.noul,
  };

  yield* Effect.annotateCurrentSpan({
    "dm_extras.promise_jev.commits": answers.commits,
    "dm_extras.promise_jev.changes": answers.changes,
    "dm_extras.promise_jev.done": answers.done,
  });

  return { answers, ...usage };
});
