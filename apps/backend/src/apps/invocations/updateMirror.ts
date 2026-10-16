import { BackgroundJobs } from "@reintersect/background-jobs";
import {
  APP_ANSWER_MIRROR_RESYNC_JOB,
  markAppAnswerMirrorPending,
  settleAppAnswerMirror,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure, markConnectCaptureOff } from "@reintersect/effect/utils";
import { Clock, Effect, Match, Option } from "effect";
import { answerMirrorDelay } from "./updateLimits";

const RESYNC_RETRY = {
  attempts: 3,
  backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
} as const;

export type AnswerMirror =
  | { readonly _tag: "Untouched" }
  | { readonly _tag: "Now"; readonly messageId: string }
  | { readonly _tag: "Later"; readonly messageId: string; readonly delayMs: number };

export interface AnswerMirrorResync {
  readonly messageId: string;
  readonly delayMs: number;
}

export interface PlanAnswerMirrorOptions {
  readonly messageId: Option.Option<string>;
  readonly final: boolean;
  readonly touched: boolean;
}

export const planAnswerMirror = Effect.fn("appInvocations.planMirror")(function* ({
  messageId,
  final,
  touched,
}: PlanAnswerMirrorOptions) {
  return yield* Option.match(
    Option.filter(messageId, () => final || touched),
    {
      onNone: () => Effect.succeed<AnswerMirror>({ _tag: "Untouched" }),
      onSome: (id) =>
        Effect.if(final, {
          onTrue: () => Effect.succeed<AnswerMirror>({ _tag: "Now", messageId: id }),
          onFalse: () =>
            Effect.map(
              answerMirrorDelay(id),
              Option.match({
                onNone: (): AnswerMirror => ({ _tag: "Now", messageId: id }),
                onSome: (delayMs): AnswerMirror => ({ _tag: "Later", messageId: id, delayMs }),
              }),
            ),
        }),
    },
  );
});

export const holdAnswerMirror = (mirror: AnswerMirror) =>
  markConnectCaptureOff.pipe(Effect.when(() => mirror._tag === "Later"));

export const recordAnswerMirror = Effect.fn("appInvocations.recordMirror")(
  function* (mirror: AnswerMirror) {
    return yield* Match.value(mirror).pipe(
      Match.tagsExhaustive({
        Untouched: () => Effect.succeed(Option.none<AnswerMirrorResync>()),
        Now: ({ messageId }) =>
          settleAppAnswerMirror(messageId).pipe(Effect.as(Option.none<AnswerMirrorResync>())),
        Later: ({ messageId, delayMs }) =>
          Effect.map(markAppAnswerMirrorPending(messageId), (fresh) =>
            Option.some<AnswerMirrorResync>({ messageId, delayMs }).pipe(
              Option.filter(() => fresh),
            ),
          ),
      }),
    );
  },
  (effect) =>
    effect.pipe(
      Effect.catchTag("RedisError", () =>
        Effect.logWarning("Tracking an app answer's mirror failed").pipe(
          Effect.as(Option.none<AnswerMirrorResync>()),
        ),
      ),
    ),
);

export const scheduleAnswerMirrorResync = Effect.fn("appInvocations.scheduleMirrorResync")(
  function* ({ messageId, delayMs }: AnswerMirrorResync) {
    const schedule = yield* BackgroundJobs;

    const fireAtMs = (yield* Clock.currentTimeMillis) + delayMs;

    yield* schedule(APP_ANSWER_MIRROR_RESYNC_JOB, {
      payload: { messageId },
      idempotencyKey: `${messageId}-${Math.ceil(fireAtMs / 1000)}`,
      delay: delayMs,
      ...RESYNC_RETRY,
    });
  },
  (effect, { messageId }) =>
    effect.pipe(
      logAndIgnoreFailure({
        label: "Scheduling an app answer mirror resync failed",
        context: { messageId },
      }),
    ),
);
