import type { TypeSafeRequestError, TypeSafeUnavailableError } from "@reintersect/effect/errors";
import type { AgreedJevState } from "#circleChat/agreed/state";
import type { AgreedJevThresholds, AgreedJevVerdict } from "#circleChat/agreed/types";
import { isRetryableTypeSafeError } from "@reintersect/effect/errors";
import { TypeSafe } from "@reintersect/effect/services";
import { Clock, Duration, Effect, Option, Schedule, Schema } from "effect";
import { AGREED_JEV_QUESTIONS, acceptsAgreement } from "#circleChat/agreed/questions";

export const INVALID_JEV_ANSWER = "InvalidJevAnswer";

export class AgreedJevError extends Schema.TaggedError<AgreedJevError>()("AgreedJevError", {
  outcome: Schema.Literal("unavailable", "failed"),
  reason: Schema.String,
}) {}

const JEV_RETRY_LIMIT = 5;

const Probability = Schema.Number.pipe(Schema.between(0, 1));

const JevAnswersSchema = Schema.Struct({
  agreed: Schema.Struct({ noul: Probability }),
  proposal: Schema.Struct({ noul: Probability }),
  pushback: Schema.Struct({ noul: Probability }),
});

type JevFailure = TypeSafeRequestError | TypeSafeUnavailableError;

const retryAfterMs = (error: JevFailure) =>
  error._tag === "TypeSafeRequestError" && error.cause._tag === "TypeSafeRateLimitedCause"
    ? error.cause.retryAfterMs
    : Option.none<number>();

const failureOf = (error: JevFailure) =>
  error._tag === "TypeSafeRequestError"
    ? new AgreedJevError({ outcome: "failed", reason: error.cause._tag })
    : new AgreedJevError({ outcome: "unavailable", reason: error._tag });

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

export interface AskJevAboutAgreementOptions {
  readonly state: AgreedJevState;
  readonly model: string;
  readonly thresholds: AgreedJevThresholds;
}

export const askJevAboutAgreement = Effect.fn("circleChat.agreed.askJev")(function* ({
  state,
  model,
  thresholds,
}: AskJevAboutAgreementOptions) {
  const typeSafe = yield* TypeSafe;

  const startedAt = yield* Clock.currentTimeMillis;
  const result = yield* typeSafe
    .systemOne({ model, state, questions: AGREED_JEV_QUESTIONS })
    .pipe(Effect.retry(jevRetry), Effect.mapError(failureOf));
  const finishedAt = yield* Clock.currentTimeMillis;

  const decoded = yield* Schema.decodeUnknown(JevAnswersSchema)(result.answers).pipe(
    Effect.mapError(() => new AgreedJevError({ outcome: "failed", reason: INVALID_JEV_ANSWER })),
  );
  const answers = {
    agreed: decoded.agreed.noul,
    proposal: decoded.proposal.noul,
    pushback: decoded.pushback.noul,
  };

  yield* Effect.annotateCurrentSpan({
    "circle_chat.agreed_jev.agreed": answers.agreed,
    "circle_chat.agreed_jev.proposal": answers.proposal,
    "circle_chat.agreed_jev.pushback": answers.pushback,
  });

  return {
    answers,
    accepted: acceptsAgreement(answers, thresholds),
    model: result.model,
    inputTokens: result.usage.input_tokens,
    latencyMs: finishedAt - startedAt,
  } satisfies AgreedJevVerdict;
});
