import { memberFocusedRedisKey, REALTIME_ACTIVITY_FOCUS_TTL } from "@reintersect/effect/schema";
import { Array, Effect, Option, pipe } from "effect";
import { readLivePresenceInstances } from "./redis";

const hasFocusedDashboard = Effect.fn("notifications.hasFocusedDashboard")(function* (
  memberId: string,
) {
  const instances = yield* readLivePresenceInstances(
    memberFocusedRedisKey(memberId),
    REALTIME_ACTIVITY_FOCUS_TTL,
  );

  return instances.length > 0;
});

export const resolveFocusedMembers = Effect.fn("notifications.resolveFocusedMembers")(function* (
  notifications: ReadonlyArray<{ readonly memberId: string }>,
) {
  const memberIds = [...new Set(notifications.map(({ memberId }) => memberId))];

  const focusChecks = yield* Effect.forEach(
    memberIds,
    (memberId) =>
      hasFocusedDashboard(memberId).pipe(
        Effect.catchAll(() =>
          Effect.logWarning("Failed to check focused dashboard presence; sending pushes", {
            memberId,
          }).pipe(Effect.as(false)),
        ),
        Effect.map((focused) => ({ focused, memberId })),
      ),
    { concurrency: 10 },
  );

  return new Set(
    pipe(
      focusChecks,
      Array.filterMap(({ focused, memberId }) => (focused ? Option.some(memberId) : Option.none())),
    ),
  );
});
