import type { ActivitySignal } from "@reintersect/effect/schema";
import type { ActivityPushPolicy } from "#lib/notifications/activityPush";
import type { CreateNotificationContext } from "#lib/notifications/types";
import { memberSignalsOf } from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Option } from "effect";
import { activityMemberIds } from "#lib/notifications/activityGate";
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
  readonly build: ActivitySignalBuilder<Payload, Dependencies> | undefined;
  readonly payload: Payload;
  readonly context: CreateNotificationContext;
  readonly memberIds: ReadonlyArray<string>;
}

export const buildNotificationSignals = Effect.fn("activity.buildNotificationSignals")(function* <
  Payload,
  Dependencies,
>({ build, payload, context, memberIds }: BuildNotificationSignalsOptions<Payload, Dependencies>) {
  if (build === undefined) return Option.none<ReadonlyArray<ActivitySignal>>();

  const activityMembers = yield* activityMemberIds(memberIds);
  const audience = Array.filter(memberIds, (memberId) => HashSet.has(activityMembers, memberId));

  if (Array.isEmptyReadonlyArray(audience)) return Option.some<ReadonlyArray<ActivitySignal>>([]);

  return Option.some(yield* build({ payload, context, memberIds: audience }));
});

export const recordNotificationSignals = Effect.fn("activity.recordNotificationSignals")(function* (
  signals: ReadonlyArray<ActivitySignal>,
  deleteKeys: ReadonlyArray<string> = [],
) {
  const inputs = Array.flatMap(signals, (signal) =>
    Array.map(memberSignalsOf(signal), (member) => ({
      signal: member,
      context: signal.context,
      deleteKeys,
    })),
  );
  const activityMembers = yield* activityMemberIds(
    Array.map(inputs, ({ signal }) => signal.memberId),
  );

  const recorded = yield* recordActivityMemberSignals(
    Array.filter(inputs, ({ signal }) => HashSet.has(activityMembers, signal.memberId)),
  );

  return {
    activityMemberIds: activityMembers,
    needsYouSubjects: interruptibleMembers(recorded),
  } satisfies ActivityPushPolicy;
});
