import type { TypeSafeRequestError, TypeSafeUnavailableError } from "@reintersect/effect/errors";
import type { RateLimiter } from "effect";
import type { ReplyChainThresholds } from "#chatImport/replyChains/questions";
import type { ReplyChainState } from "#chatImport/replyChains/state";
import { isRetryableTypeSafeError } from "@reintersect/effect/errors";
import { TypeSafe } from "@reintersect/effect/services";
import { Clock, Duration, Effect, Option, Schedule, Schema } from "effect";
import {
  acceptsReplyChain,
  normalizedSubstance,
  REPLY_CHAIN_QUESTIONS,
  SUBSTANCE_LEVELS,
} from "#chatImport/replyChains/questions";

export const INVALID_JEV_ANSWER = "InvalidJevAnswer";

export class ReplyChainJevError extends Schema.TaggedError<ReplyChainJevError>()(
  "ReplyChainJevError",
  { reason: Schema.String },
) {}

const JEV_RETRY_LIMIT = 5;

const Probability = Schema.Number.pipe(Schema.between(0, 1));

const JevAnswersSchema = Schema.Struct({
  conversation: Schema.Struct({ noul: Probability }),
  smallTalk: Schema.Struct({ noul: Probability }),
  substance: Schema.Struct({
    score: Schema.Number.pipe(Schema.between(0, SUBSTANCE_LEVELS.length - 1)),
  }),
});

type JevFailure = TypeSafeRequestError | TypeSafeUnavailableError;

const retryAfterMs = (error: JevFailure) =>
  error._tag === "TypeSafeRequestError" && error.cause._tag === "TypeSafeRateLimitedCause"
    ? error.cause.retryAfterMs
    : Option.none<number>();

const failureReason = (error: JevFailure) =>
  error._tag === "TypeSafeRequestError" ? error.cause._tag : error._tag;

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

export interface AskJevOptions {
  readonly state: ReplyChainState;
  readonly model: string;
  readonly thresholds: ReplyChainThresholds;
  readonly limit: RateLimiter.RateLimiter;
}

export const askJevAboutChain = Effect.fn("chatImport.replyChains.askJev")(function* ({
  state,
  model,
  thresholds,
  limit,
}: AskJevOptions) {
  const typeSafe = yield* TypeSafe;

  const startedAt = yield* Clock.currentTimeMillis;
  const result = yield* limit(
    typeSafe.systemOne({ model, state, questions: REPLY_CHAIN_QUESTIONS }),
  ).pipe(
    Effect.retry(jevRetry),
    Effect.mapError((error) => new ReplyChainJevError({ reason: failureReason(error) })),
  );
  const finishedAt = yield* Clock.currentTimeMillis;

  const decoded = yield* Schema.decodeUnknown(JevAnswersSchema)(result.answers).pipe(
    Effect.mapError(() => new ReplyChainJevError({ reason: INVALID_JEV_ANSWER })),
  );
  const answers = {
    conversation: decoded.conversation.noul,
    smallTalk: decoded.smallTalk.noul,
    substance: normalizedSubstance(decoded.substance.score),
  };

  return {
    answers,
    accepted: acceptsReplyChain(answers, thresholds),
    model: result.model,
    inputTokens: result.usage.input_tokens,
    latencyMs: finishedAt - startedAt,
  };
});
