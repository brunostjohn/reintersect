import type { QuietWindow, QuietWindowTarget } from "#lib/jobs/quietWindow";
import type { CirclePass, DelayedJob, EnqueueError, PassStep } from "./types.ts";
import { Clock, Duration, Effect, Option, Random } from "effect";
import {
  completeQuietWindow,
  deleteQuietWindow,
  isQuietWindowDue,
  readQuietWindow,
} from "#lib/jobs/quietWindow";
import { BUSY_RETRY_MAX, BUSY_RETRY_MIN, MAX_BUSY_WAITS } from "./windows.ts";

export const untilDeadline = (deadlineAt: number) =>
  Effect.map(Clock.currentTimeMillis, (nowMs) => Math.max(0, deadlineAt - nowMs));

export interface WhenWindowDueOptions<E, R, E2, R2> extends QuietWindowTarget {
  readonly deadlineAt: number;
  readonly digest: Effect.Effect<boolean, E, R>;
  readonly reschedule: (window: QuietWindow) => Effect.Effect<void, E2, R2>;
}

export const whenWindowDue = <E, R, E2, R2>({
  key,
  timing,
  deadlineAt,
  digest,
  reschedule,
}: WhenWindowDueOptions<E, R, E2, R2>) =>
  Effect.gen(function* () {
    const stored = yield* readQuietWindow(key);
    const nowMs = yield* Clock.currentTimeMillis;
    const due = Option.filter(
      stored,
      (window) => window.deadlineAt === deadlineAt && isQuietWindowDue(window, nowMs),
    );

    if (Option.isNone(due)) return;

    const digested = yield* digest;

    if (!digested) return;

    const next = yield* completeQuietWindow({
      key,
      timing,
      digestedThroughId: due.value.throughActivityId,
    });

    yield* Effect.transposeMapOption(next, reschedule);
  });

export interface ReleaseWindowOptions {
  readonly key: string;
  readonly deadlineAt: number;
}

export const releaseWindow = Effect.fn("circleChat.jobs.releaseWindow")(function* ({
  key,
  deadlineAt,
}: ReleaseWindowOptions) {
  const stored = yield* readQuietWindow(key);

  yield* deleteQuietWindow(key).pipe(
    Effect.when(() => Option.exists(stored, (window) => window.deadlineAt === deadlineAt)),
  );
});

export interface RetryWhenBusyOptions<E> {
  readonly wait: number;
  readonly requestKey: string;
  readonly retry: (delayMs: number) => Effect.Effect<void, E>;
}

export const retryWhenBusy = <E>({ wait, requestKey, retry }: RetryWhenBusyOptions<E>) =>
  Effect.gen(function* () {
    if (wait >= MAX_BUSY_WAITS) {
      yield* Effect.logWarning("Stopped waiting for a busy circle; the sweep restarts it", {
        requestKey,
      });

      return true;
    }

    const delayMs = yield* Random.nextIntBetween(
      Duration.toMillis(BUSY_RETRY_MIN),
      Duration.toMillis(BUSY_RETRY_MAX),
    );

    yield* retry(delayMs);

    return false;
  });

export interface RunCirclePassOptions<E, R> {
  readonly payload: CirclePass;
  readonly requestKey: string;
  readonly window: QuietWindowTarget;
  readonly step: Effect.Effect<PassStep, E, R>;
  readonly enqueue: (job: DelayedJob<CirclePass>) => Effect.Effect<void, EnqueueError>;
}

export const runCirclePass = <E, R>({
  payload,
  requestKey,
  window,
  step,
  enqueue,
}: RunCirclePassOptions<E, R>) => {
  const digest = Effect.gen(function* () {
    const outcome = yield* step;

    if (outcome._tag === "Busy") {
      return yield* retryWhenBusy({
        wait: payload.wait,
        requestKey,
        retry: (delayMs) => enqueue({ payload: { ...payload, wait: payload.wait + 1 }, delayMs }),
      });
    }

    const { more } = outcome;

    yield* enqueue({ payload: { ...payload, more: payload.more + 1, wait: 0 }, delayMs: 0 }).pipe(
      Effect.when(() => more),
    );

    return true;
  });

  return Effect.if(payload.more > 0, {
    onTrue: () => Effect.asVoid(digest),
    onFalse: () =>
      whenWindowDue({
        ...window,
        deadlineAt: payload.deadlineAt,
        digest,
        reschedule: ({ deadlineAt }) =>
          Effect.flatMap(untilDeadline(deadlineAt), (delayMs) =>
            enqueue({
              payload: { teamId: payload.teamId, deadlineAt, restartKey: null, more: 0, wait: 0 },
              delayMs,
            }),
          ),
      }),
  });
};
