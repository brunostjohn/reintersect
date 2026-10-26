import { activitySubjectKey } from "@reintersect/effect/schema";
import { Effect, HashMap, HashSet, Option } from "effect";
import { settleActivityRequests } from "#activity/settleRows";
import { EMPTY_ACTIVITY_FACTS } from "#lib/notifications/activityFields";
import { activityInstalled, activityMemberIds } from "#lib/notifications/activityGate";
import { recordActivity, removeActivityBySourceKeys } from "#lib/notifications/activityWriter";

export interface DmActivityOptions {
  readonly memberId: string;
  readonly partnerMemberId: string;
}

export interface MarkDmWaitingOptions extends DmActivityOptions {
  readonly evidenceMessageId: string;
}

export const directSourceKey = (partnerMemberId: string) => `direct:${partnerMemberId}`;

export const dmWaitingSourceKey = (partnerMemberId: string) =>
  `waiting:${activitySubjectKey("dm", partnerMemberId)}`;

export const markDmWaiting = Effect.fn("activity.dm.markWaiting")(function* ({
  memberId,
  partnerMemberId,
  evidenceMessageId,
}: MarkDmWaitingOptions) {
  const activityMembers = yield* activityMemberIds([memberId]);
  if (!HashSet.has(activityMembers, memberId)) return;

  yield* recordActivity({
    plan: {
      kind: Option.some("conversation-waiting-on-you"),
      facts: EMPTY_ACTIVITY_FACTS,
      deleteKeys: [],
      actorRefs: [],
      events: [
        {
          memberId,
          subjectKey: activitySubjectKey("dm", partnerMemberId),
          classification: {
            subjectKind: "dm",
            subjectId: partnerMemberId,
            reason: "waitingOnYou",
            tier: "needsYou",
            verb: "reply",
            target: evidenceMessageId,
            actorId: partnerMemberId,
            sourceKey: Option.some(dmWaitingSourceKey(partnerMemberId)),
          },
        },
      ],
    },
    sourceKeyByMemberId: HashMap.empty(),
  });
});

export interface ClearDmDirectOptions extends DmActivityOptions {
  readonly throughAt: number;
}

export const clearDmDirect = Effect.fn("activity.dm.clearDirect")(function* ({
  memberId,
  partnerMemberId,
  throughAt,
}: ClearDmDirectOptions) {
  yield* removeActivityBySourceKeys({
    memberIds: [memberId],
    sourceKeys: [directSourceKey(partnerMemberId), dmWaitingSourceKey(partnerMemberId)],
  }).pipe(Effect.whenEffect(activityInstalled));
  yield* settleActivityRequests({
    memberIds: [memberId],
    subjectKeys: [activitySubjectKey("dm", partnerMemberId)],
    settles: ({ reason, occurredAt }) =>
      (reason === "direct" || reason === "waitingOnYou") && occurredAt <= throughAt,
  });
});
