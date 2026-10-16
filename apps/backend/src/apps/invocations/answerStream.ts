import type { AppAnswerStreamEndReason } from "@reintersect/effect/services";
import { REINTERSECT_APP_INVOCATION_UPDATE_WINDOW } from "@reintersect/api/apps";
import { BackgroundJobs } from "@reintersect/background-jobs";
import {
  APP_ANSWER_STREAM_CLOSE_JOB,
  discardAppAnswerStream,
  endAppAnswerStream,
  startAppAnswerStream,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Duration, Effect } from "effect";

const MINUTE_MS = Duration.toMillis(Duration.minutes(1));

const CLOSE_RETRY = {
  attempts: 3,
  backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
} as const;

export const scheduleAnswerStreamClose = Effect.fn("appInvocations.scheduleStreamClose")(
  function* (invocationId: string) {
    const schedule = yield* BackgroundJobs;

    const nowMs = yield* Clock.currentTimeMillis;
    const bucket = Math.ceil(
      (nowMs + Duration.toMillis(REINTERSECT_APP_INVOCATION_UPDATE_WINDOW)) / MINUTE_MS,
    );

    yield* schedule(APP_ANSWER_STREAM_CLOSE_JOB, {
      payload: { invocationId },
      idempotencyKey: `${invocationId}-${bucket}`,
      delay: bucket * MINUTE_MS - nowMs,
      ...CLOSE_RETRY,
    });
  },
  (effect, invocationId) =>
    effect.pipe(
      logAndIgnoreFailure({
        label: "Scheduling an app answer stream close failed",
        context: { invocationId },
      }),
    ),
);

const startedAnswerStream = (invocationId: string) =>
  startAppAnswerStream(invocationId).pipe(
    Effect.catchTag("RedisError", () =>
      Effect.logWarning("Starting an app answer stream failed", { invocationId }).pipe(
        Effect.as(false),
      ),
    ),
  );

export interface AnswerInStreamOptions {
  readonly invocationId: string;
  readonly streams: boolean;
}

export const answerInStream =
  ({ invocationId, streams }: AnswerInStreamOptions) =>
  <A, E, R>(answer: Effect.Effect<A, E, R>) =>
    Effect.if(streams, {
      onFalse: () => answer,
      onTrue: () =>
        Effect.flatMap(startedAnswerStream(invocationId), (started) =>
          answer.pipe(
            Effect.tapError(() =>
              discardAppAnswerStream(invocationId).pipe(
                Effect.when(() => started),
                logAndIgnoreFailure({
                  label: "Discarding an app answer stream failed",
                  context: { invocationId },
                }),
              ),
            ),
            Effect.tap(() => scheduleAnswerStreamClose(invocationId)),
          ),
        ),
    });

export interface FinishAnswerStreamOptions {
  readonly invocationId: string;
  readonly reason: AppAnswerStreamEndReason;
}

export const finishAnswerStream = Effect.fn("appInvocations.finishStream")(
  function* ({ invocationId, reason }: FinishAnswerStreamOptions) {
    const endedAt = new Date(yield* Clock.currentTimeMillis);

    yield* endAppAnswerStream({ invocationId, reason, endedAt });
  },
  (effect, { invocationId }) =>
    effect.pipe(
      logAndIgnoreFailure({
        label: "Recording the end of an app answer stream failed",
        context: { invocationId },
      }),
    ),
);
