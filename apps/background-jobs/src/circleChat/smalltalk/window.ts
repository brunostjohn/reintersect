import type { QuietWindow, QuietWindowTiming } from "#lib/jobs/quietWindow";
import { Clock, Duration, Effect, Option } from "effect";
import { CIRCLE_CHAT_PERIODIC_JOB_OPTIONS } from "#circleChat/periodicJobs";
import { CircleChatPeriodicScheduling } from "#circleChat/periodicScheduling";
import { advanceQuietWindows, quietWindowJobKey } from "#lib/jobs/quietWindow";

export const EXTRACT_SMALLTALK_MEMORY_JOB = "extract-circle-chat-smalltalk-memory";

export const SMALLTALK_PENDING_HORIZON = Duration.hours(1);

export const SMALLTALK_MEMORY_TIMING: QuietWindowTiming = {
  quietPeriod: SMALLTALK_PENDING_HORIZON,
  maximumDuration: Duration.hours(6),
};

export const smalltalkWindowKey = (teamId: string) => `${EXTRACT_SMALLTALK_MEMORY_JOB}:${teamId}`;

export interface SmalltalkWindowJobOptions {
  readonly teamId: string;
  readonly window: QuietWindow;
  readonly nowMs: number;
}

export const smalltalkWindowJob = ({ teamId, window, nowMs }: SmalltalkWindowJobOptions) => ({
  payload: { teamId, trigger: "window" as const },
  idempotencyKey: quietWindowJobKey(window),
  delay: Math.max(0, window.deadlineAt - nowMs),
  ...CIRCLE_CHAT_PERIODIC_JOB_OPTIONS,
});

export interface AdvanceSmalltalkMemoryWindowOptions {
  readonly teamId: string;
  readonly entryId: string;
  readonly occurredAt: number;
}

export const advanceSmalltalkMemoryWindow = Effect.fn("circleChat.smalltalk.advance")(function* ({
  teamId,
  entryId,
  occurredAt,
}: AdvanceSmalltalkMemoryWindowOptions) {
  const scheduling = yield* CircleChatPeriodicScheduling;
  const nowMs = yield* Clock.currentTimeMillis;

  const [window] = yield* advanceQuietWindows({
    activity: { id: entryId, occurredAt },
    windows: [{ key: smalltalkWindowKey(teamId), timing: SMALLTALK_MEMORY_TIMING }],
  });

  yield* Effect.transposeMapOption(Option.fromNullable(window), (advanced) =>
    scheduling.smalltalkWindow({ teamId, window: advanced, nowMs }),
  );
});
