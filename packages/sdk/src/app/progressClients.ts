import type { DecodedAnswer } from "./answers";
import type { ProgressRun } from "./progressTypes";
import { Duration, Effect, Option, Predicate, Schedule, Schema } from "effect";
import { HandlerClients } from "./handlerClient";

const RATE_LIMIT_RETRIES = 5;

const RateLimitedSchema = Schema.TaggedStruct("ReintersectAppInvocationUpdateRateLimitedError", {
  retryAfterMs: Schema.Number,
});

export const isRateLimited = Schema.is(RateLimitedSchema);

const rateLimitedRetry = Schedule.recurWhile(isRateLimited).pipe(
  Schedule.intersect(Schedule.recurs(RATE_LIMIT_RETRIES)),
  Schedule.addDelay(([error]) =>
    Option.match(Schema.decodeUnknownOption(RateLimitedSchema)(error), {
      onNone: () => Duration.zero,
      onSome: ({ retryAfterMs }) => Duration.millis(retryAfterMs),
    }),
  ),
  Schedule.jitteredWith({ min: 1, max: 1.2 }),
);

const PENDING_RETRY_START = Duration.millis(200);

const PENDING_RETRY_STEP_LIMIT = Duration.seconds(2);

const PENDING_RETRY_BUDGET = Duration.seconds(10);

const isPending = Predicate.isTagged("ReintersectAppInteractionPendingError");

const pendingRetry = Schedule.exponential(PENDING_RETRY_START).pipe(
  Schedule.union(Schedule.spaced(PENDING_RETRY_STEP_LIMIT)),
  Schedule.jittered,
  Schedule.upTo(PENDING_RETRY_BUDGET),
  Schedule.whileInput(isPending),
);

export const isClosed = Predicate.isTagged("ReintersectAppInvocationClosedError");

const session = (run: ProgressRun) => run.options.services["~session"];

const interactionToken = (run: ProgressRun) => run.options.invocation.interactionToken;

export const respondWith = (run: ProgressRun, answer: DecodedAnswer) =>
  Effect.flatMap(HandlerClients, (clients) =>
    clients.respond(session(run), {
      interactionToken: interactionToken(run),
      answer,
      streaming: true,
    }),
  );

export const updateWith = (run: ProgressRun, answer: DecodedAnswer, final: boolean) => {
  const update = Effect.flatMap(HandlerClients, (clients) =>
    clients.update(session(run), { interactionToken: interactionToken(run), answer, final }),
  ).pipe(Effect.retry(pendingRetry));

  return final ? update : Effect.retry(update, rateLimitedRetry);
};
