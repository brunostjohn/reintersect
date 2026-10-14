import type { QuietWindow, QuietWindowTiming } from "#lib/jobs/quietWindow";
import { Clock, Duration, Effect, Option } from "effect";
import { Notifications } from "#exports/services/notifications";
import {
  advanceQuietWindows,
  completeQuietWindow,
  isQuietWindowDue,
  quietWindowJobKey,
  readQuietWindow,
} from "#lib/jobs/quietWindow";
import { tryRedis } from "#lib/notifications/redis";
import {
  LOOP_DIGEST_NOTIFICATION,
  loopActivityId,
} from "#notifications/circleChat/loopChangesContent";
import { CircleChatNotificationScheduling } from "#notifications/circleChat/scheduling";

const LOOP_DIGEST_TIMING: QuietWindowTiming = {
  quietPeriod: Duration.minutes(30),
  maximumDuration: Duration.hours(6),
};

const LOOP_DIGEST_CURSOR_TTL = Duration.days(7);

const loopWindowKey = (teamId: string) => `${LOOP_DIGEST_NOTIFICATION}:${teamId}`;

const cursorKey = (teamId: string) =>
  `reintersect::circle-chat::loop-digest::{${teamId}}::digested-through`;

const scheduleFlush = Effect.fn("circleChat.notifications.scheduleLoopFlush")(function* (
  teamId: string,
  window: QuietWindow,
) {
  const scheduling = yield* CircleChatNotificationScheduling;
  const now = yield* Clock.currentTimeMillis;

  yield* scheduling.flushLoopDigest({
    teamId,
    delayMs: Math.max(0, window.deadlineAt - now),
    idempotencyKey: quietWindowJobKey(window),
  });
});

interface AdvanceLoopDigestOptions {
  readonly teamId: string;
  readonly change: { readonly id: string; readonly createdAt: Date };
}

export const advanceLoopDigest = Effect.fn("circleChat.notifications.advanceLoopDigest")(
  function* ({ teamId, change }: AdvanceLoopDigestOptions) {
    const now = yield* Clock.currentTimeMillis;

    const [window] = yield* advanceQuietWindows({
      activity: { id: loopActivityId(change), occurredAt: now },
      windows: [{ key: loopWindowKey(teamId), timing: LOOP_DIGEST_TIMING }],
    });

    yield* Effect.transposeMapOption(Option.fromNullable(window), (advanced) =>
      scheduleFlush(teamId, advanced),
    );
  },
);

const readDigestedThrough = (teamId: string) =>
  tryRedis(async (redis) => redis.get(cursorKey(teamId))).pipe(Effect.map(Option.fromNullable));

const writeDigestedThrough = (teamId: string, throughActivityId: string) =>
  tryRedis(async (redis) =>
    redis.set(
      cursorKey(teamId),
      throughActivityId,
      "PX",
      Duration.toMillis(LOOP_DIGEST_CURSOR_TTL),
    ),
  );

export const flushLoopDigest = Effect.fn("circleChat.notifications.flushLoopDigest")(function* (
  teamId: string,
) {
  const notify = yield* Notifications;
  const now = yield* Clock.currentTimeMillis;

  const window = yield* readQuietWindow(loopWindowKey(teamId));

  if (Option.isNone(window) || !isQuietWindowDue(window.value, now)) return;

  const { throughActivityId } = window.value;
  const digestedThrough = yield* readDigestedThrough(teamId);
  const pending = Option.match(digestedThrough, {
    onNone: () => true,
    onSome: (cursor) => throughActivityId > cursor,
  });

  yield* notify(LOOP_DIGEST_NOTIFICATION, {
    payload: {
      teamId,
      afterActivityId: Option.getOrNull(digestedThrough),
      throughActivityId,
    },
    idempotencyKey: `${teamId}-${throughActivityId}`,
  }).pipe(
    Effect.zipRight(writeDigestedThrough(teamId, throughActivityId)),
    Effect.when(() => pending),
  );

  const next = yield* completeQuietWindow({
    key: loopWindowKey(teamId),
    timing: LOOP_DIGEST_TIMING,
    digestedThroughId: throughActivityId,
  });

  yield* Effect.transposeMapOption(next, (continued) => scheduleFlush(teamId, continued));
});
