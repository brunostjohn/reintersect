import type { Notification } from "./types";
import { Array, Effect, HashMap, HashSet, Option } from "effect";
import { activityMemberIds } from "./activityGate";
import { activityPushPolicy, LEGACY_PUSH_POLICY } from "./activityPush";
import { planActivity, recordActivity } from "./activityWriter";

interface RecordEphemeralActivityOptions {
  readonly notificationType: string;
  readonly notification: Notification;
  readonly memberIds: ReadonlyArray<string>;
  readonly actorId: string | undefined;
}

export const recordEphemeralActivity = Effect.fn("activity.recordEphemeral")(function* ({
  notificationType,
  notification,
  memberIds,
  actorId,
}: RecordEphemeralActivityOptions) {
  const activityMembers = yield* activityMemberIds(memberIds);
  const planned = Array.filter(memberIds, (memberId) => HashSet.has(activityMembers, memberId));

  if (Array.isEmptyReadonlyArray(planned)) return LEGACY_PUSH_POLICY;

  const plan = yield* planActivity({
    notificationType,
    data: notification.data,
    deleteKeys: notification.deleteKeys,
    memberIds: planned,
    actorId,
  });

  yield* recordActivity({ plan, sourceKeyByMemberId: HashMap.empty() });

  return activityPushPolicy({ activityMemberIds: activityMembers, plan: Option.some(plan) });
});
