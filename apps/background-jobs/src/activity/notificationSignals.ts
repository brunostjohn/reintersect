import type { ActivitySignal } from "@reintersect/effect/schema";
import type { ActivityPushPolicy } from "#lib/notifications/activityPush";
import type { CreateNotificationContext } from "#lib/notifications/types";
import { memberSignalsOf } from "@reintersect/effect/schema";
import { Array, Effect, Option } from "effect";
import { advanceActivitySummaries } from "#activity/summary/window";
import { NO_ACTIVITY_PUSHES } from "#lib/notifications/activityPush";
import { interruptibleMembers, recordActivityMemberSignals } from "./recordSignals";

export interface ActivitySignalBuilderInput<Payload> {
  readonly payload: Payload;
  readonly context: CreateNotificationContext;
  readonly memberIds: ReadonlyArray<string>;
}

export type ActivitySignalBuilder<Payload, Dependencies> = (
  input: ActivitySignalBuilderInput<Payload>,
) => Effect.Effect<ReadonlyArray<ActivitySignal>, unknown, Dependencies>;

interface BuildNotificationSignalsOptions<Payload, Dependencies> {
  readonly build: ActivitySignalBuilder<Payload, Dependencies>;
  readonly payload: Payload;
  readonly context: CreateNotificationContext;
  readonly memberIds: ReadonlyArray<string>;
}

export const buildNotificationSignals = Effect.fn("activity.buildNotificationSignals")(function* <
  Payload,
  Dependencies,
>({ build, payload, context, memberIds }: BuildNotificationSignalsOptions<Payload, Dependencies>) {
  if (Array.isEmptyReadonlyArray(memberIds)) return Option.some<ReadonlyArray<ActivitySignal>>([]);

  return Option.some(yield* build({ payload, context, memberIds }));
});

export const recordNotificationSignals = Effect.fn("activity.recordNotificationSignals")(function* (
  signals: ReadonlyArray<ActivitySignal>,
  deleteKeys: ReadonlyArray<string> = [],
) {
  if (Array.isEmptyReadonlyArray(signals)) return NO_ACTIVITY_PUSHES;

  const recorded = yield* recordActivityMemberSignals(
    Array.flatMap(signals, (signal) =>
      Array.map(memberSignalsOf(signal), (member) => ({
        signal: member,
        context: signal.context,
        deleteKeys,
      })),
    ),
  );

  yield* advanceActivitySummaries(
    Array.filterMap(recorded, ({ memberId, subjectKey, revisedSummary }) =>
      Option.map(revisedSummary, (revised) => ({ memberId, subjectKey, ...revised })),
    ),
  );

  return { needsYouSubjects: interruptibleMembers(recorded) } satisfies ActivityPushPolicy;
});
