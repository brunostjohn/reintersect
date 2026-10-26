import type { ActivitySignal } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { activitySubjectKey } from "@reintersect/effect/schema";
import { Clock, Effect } from "effect";
import { recordActivitySignals } from "#activity/recordSignals";
import { settleActivityRequests } from "#activity/settleRows";
import { contextOfFacts } from "#activity/signals/conversation";
import { EMPTY_ACTIVITY_FACTS } from "#lib/notifications/activityFields";
import { activityInstalled } from "#lib/notifications/activityGate";

export interface DmActivityOptions {
  readonly memberId: string;
  readonly partnerMemberId: string;
}

export interface MarkDmWaitingOptions extends DmActivityOptions {
  readonly evidenceMessageId: string;
}

export const markDmWaiting = Effect.fn("activity.dm.markWaiting")(function* ({
  memberId,
  partnerMemberId,
  evidenceMessageId,
}: MarkDmWaitingOptions) {
  const db = yield* PrismaService;

  if (!(yield* activityInstalled)) return;

  const member = yield* db.member.findUnique({
    where: { id: memberId },
    select: { organizationId: true },
  });

  if (member === null) return;

  const evidence = yield* db.memberChatMessage.findUnique({
    where: { id: evidenceMessageId },
    select: { createdAt: true },
  });
  const occurredAt = evidence?.createdAt.getTime() ?? (yield* Clock.currentTimeMillis);

  const reply = yield* db.memberChatMessage.findFirst({
    where: { fromMemberId: memberId, toMemberId: partnerMemberId, kind: "message" },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  const identity = `waiting:${activitySubjectKey("dm", partnerMemberId)}:${evidenceMessageId}`;
  const signal: ActivitySignal = {
    kind: "conversation-waiting-on-you",
    organizationId: member.organizationId,
    context: contextOfFacts(EMPTY_ACTIVITY_FACTS),
    subject: { kind: "dm", id: partnerMemberId },
    occurrenceKey: identity,
    actorId: partnerMemberId,
    occurredAt,
    watchingMemberIds: [],
    audience: [
      {
        memberId,
        reason: "waitingOnYou",
        tier: "needsYou",
        verb: "reply",
        target: evidenceMessageId,
        readAt: null,
        repliedAt: reply?.createdAt.getTime() ?? null,
        request: { identity, mode: "conversational" },
      },
    ],
  };

  yield* recordActivitySignals([signal]);
});

export interface ClearDmDirectOptions extends DmActivityOptions {
  readonly throughAt: number;
}

export const clearDmDirect = Effect.fn("activity.dm.clearDirect")(function* ({
  memberId,
  partnerMemberId,
  throughAt,
}: ClearDmDirectOptions) {
  yield* settleActivityRequests({
    memberIds: [memberId],
    subjectKeys: [activitySubjectKey("dm", partnerMemberId)],
    settles: ({ reason, occurredAt }) =>
      (reason === "direct" || reason === "waitingOnYou") && occurredAt <= throughAt,
  });
});
