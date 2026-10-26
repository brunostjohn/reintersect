import type { ActivitySignal } from "@reintersect/effect/schema";
import type { ActivitySignalBuilderInput } from "#activity/notificationSignals";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, Match, Option } from "effect";
import { counterpartNudgeIdentity } from "#activity/counterpartNudges";
import { personPromiseNudgeIdentity, personPromiseSubject } from "#activity/personPromiseNudges";
import { PROMISE_OVERDUE_AFTER } from "#dmExtras/constants";
import { loadActivityFacts } from "#lib/notifications/activityFacts";
import { contextOfFacts } from "./conversation";
import { messageOccurrence } from "./messages";

interface FollowUpSubject {
  readonly kind: "dm" | "conversation" | "chatMessage";
  readonly id: string;
}

const NO_CONTEXT = {
  circleId: null,
  cardId: null,
  title: null,
  titleByMachine: false,
  agentKind: null,
};

export const followUpDueSignals = Effect.fn("activity.signals.followUpDue")(function* ({
  payload: { followUpId },
  memberIds,
}: ActivitySignalBuilderInput<{ readonly followUpId: string }>) {
  const db = yield* PrismaService;

  const followUp = yield* db.followUp.findUnique({
    where: { id: followUpId },
    select: {
      organizationId: true,
      memberId: true,
      kind: true,
      dmMessageId: true,
      chatMessageId: true,
      partnerMemberId: true,
      dueAt: true,
    },
  });

  if (followUp === null || !Array.contains(memberIds, followUp.memberId)) return [];

  const chat = yield* Effect.transposeMapOption(
    Option.fromNullable(followUp.chatMessageId),
    messageOccurrence,
  ).pipe(Effect.map(Option.flatten));
  const subject = Option.match(Option.fromNullable(followUp.partnerMemberId), {
    onNone: () => Option.map(chat, ({ place }): FollowUpSubject => place.subject),
    onSome: (partnerId) => Option.some<FollowUpSubject>({ kind: "dm", id: partnerId }),
  });
  const facts = yield* Option.match(chat, {
    onNone: () => Effect.succeed(Option.none<ReturnType<typeof contextOfFacts>>()),
    onSome: (occurrence) =>
      Effect.map(
        loadActivityFacts("conversation", {
          postId:
            occurrence.place.subject.kind === "conversation" ? occurrence.place.subject.id : null,
          messageId: occurrence.messageId,
          circleId: occurrence.teamId,
        }),
        (loaded) => Option.some(contextOfFacts(loaded)),
      ),
  });

  return Option.toArray(
    Option.map(
      subject,
      (found): ActivitySignal => ({
        kind: "follow-up-due",
        organizationId: followUp.organizationId,
        context: Option.getOrElse(facts, () => NO_CONTEXT),
        subject: found,
        occurrenceKey: `followUp:${followUpId}:${followUp.dueAt.getTime()}`,
        actorId: followUp.partnerMemberId,
        occurredAt: followUp.dueAt.getTime(),
        watchingMemberIds: [],
        audience: [
          {
            memberId: followUp.memberId,
            reason: "followUp",
            tier: "needsYou",
            verb: followUp.kind === "remindMe" ? "markDone" : "reply",
            target: followUp.dmMessageId ?? followUp.chatMessageId,
            readAt: null,
            repliedAt: null,
            request: { identity: `followUp:${followUpId}`, mode: "exact" },
          },
        ],
      }),
    ),
  );
});

export const promiseDueSignals = Effect.fn("activity.signals.promiseDue")(function* ({
  payload: { promiseId, overdue, dueAt },
  memberIds,
}: ActivitySignalBuilderInput<{
  readonly promiseId: string;
  readonly overdue: boolean;
  readonly dueAt: number;
}>) {
  const db = yield* PrismaService;

  const promise = yield* db.memberPromise.findUnique({
    where: { id: promiseId },
    select: { ownerMemberId: true, owner: { select: { organizationId: true } } },
  });

  if (promise === null || !Array.contains(memberIds, promise.ownerMemberId)) return [];

  const facts = yield* loadActivityFacts("promise", { promiseId });
  const phase = overdue ? "overdue" : "due";

  return [
    {
      kind: "promise-due",
      organizationId: promise.owner.organizationId,
      context: contextOfFacts(facts),
      subject: { kind: "promise", id: promiseId },
      occurrenceKey: `promise:${promiseId}:${phase}:${dueAt}`,
      actorId: null,
      occurredAt: overdue ? dueAt + Duration.toMillis(PROMISE_OVERDUE_AFTER) : dueAt,
      watchingMemberIds: [],
      audience: [
        {
          memberId: promise.ownerMemberId,
          reason: overdue ? "promiseOverdue" : "promiseDue",
          tier: facts.promiseDueNeedsYou ? "needsYou" : "worthKnowing",
          verb: "markDone",
          target: null,
          readAt: null,
          repliedAt: null,
          request: facts.promiseDueNeedsYou
            ? { identity: `promise:${promiseId}`, mode: "exact" }
            : null,
        },
      ],
    } satisfies ActivitySignal,
  ];
});

export const counterpartOverdueSignals = Effect.fn("activity.signals.counterpartOverdue")(
  function* ({
    payload: { callId, memoryId },
    memberIds,
  }: ActivitySignalBuilderInput<{ readonly callId: string; readonly memoryId: string }>) {
    const db = yield* PrismaService;

    const call = yield* db.call.findUnique({
      where: { id: callId },
      select: { organizationId: true, endedAt: true, createdAt: true },
    });
    const memory = yield* db.agentMemory.findUnique({
      where: { id: memoryId },
      select: { dueAt: true },
    });

    if (call === null) return [];

    const overdueAt = (memory?.dueAt ?? call.endedAt ?? call.createdAt).getTime();
    const identity = counterpartNudgeIdentity({ memoryId, overdueAt });

    const facts = yield* loadActivityFacts("call", { callId });

    return [
      {
        kind: "counterpart-promise-overdue",
        organizationId: call.organizationId,
        context: contextOfFacts(facts),
        subject: { kind: "promise", id: memoryId },
        occurrenceKey: `memory:${memoryId}:overdue:${overdueAt}`,
        actorId: null,
        occurredAt: overdueAt,
        watchingMemberIds: [],
        audience: Array.map(memberIds, (memberId) => ({
          memberId,
          reason: "promiseTheirs" as const,
          tier: "needsYou" as const,
          verb: "nudge" as const,
          target: null,
          readAt: null,
          repliedAt: null,
          request: { identity, mode: "exact" as const },
        })),
      } satisfies ActivitySignal,
    ];
  },
);

export const externalPromiseOverdueSignals = Effect.fn("activity.signals.externalPromiseOverdue")(
  function* ({
    payload: { personPromiseId },
    memberIds,
  }: ActivitySignalBuilderInput<{ readonly personPromiseId: string }>) {
    const db = yield* PrismaService;

    const promise = yield* db.personPromise.findUnique({
      where: { id: personPromiseId },
      select: { organizationId: true, callId: true, postId: true, dueAt: true, createdAt: true },
    });

    if (promise === null) return [];

    const subject = personPromiseSubject(promise);

    if (Option.isNone(subject)) return [];

    const overdueAt = (promise.dueAt ?? promise.createdAt).getTime();
    const facts = yield* Match.value(subject.value).pipe(
      Match.when({ kind: "call" }, ({ id }) => loadActivityFacts("call", { callId: id })),
      Match.when({ kind: "conversation" }, ({ id }) =>
        loadActivityFacts("conversation", { postId: id }),
      ),
      Match.exhaustive,
    );

    return [
      {
        kind: "external-promise-overdue",
        organizationId: promise.organizationId,
        context: contextOfFacts(facts),
        subject: subject.value,
        occurrenceKey: `personPromise:${personPromiseId}:overdue:${overdueAt}`,
        actorId: null,
        occurredAt: overdueAt,
        watchingMemberIds: [],
        audience: Array.map(memberIds, (memberId) => ({
          memberId,
          reason: "promiseTheirs" as const,
          tier: "needsYou" as const,
          verb: "nudge" as const,
          target: null,
          readAt: null,
          repliedAt: null,
          request: {
            identity: personPromiseNudgeIdentity({ personPromiseId, overdueAt }),
            mode: "exact" as const,
          },
        })),
      } satisfies ActivitySignal,
    ];
  },
);

export const moveRequestedSignals = Effect.fn("activity.signals.moveRequested")(function* ({
  payload: { moveRequestId },
  memberIds,
}: ActivitySignalBuilderInput<{ readonly moveRequestId: string }>) {
  const db = yield* PrismaService;

  const move = yield* db.dmMoveRequest.findUnique({
    where: { id: moveRequestId },
    select: {
      partnerMemberId: true,
      requesterMemberId: true,
      createdAt: true,
      partner: { select: { organizationId: true } },
    },
  });

  if (move === null || !Array.contains(memberIds, move.partnerMemberId)) return [];

  return [
    {
      kind: "move-requested",
      organizationId: move.partner.organizationId,
      context: NO_CONTEXT,
      subject: { kind: "moveRequest", id: moveRequestId },
      occurrenceKey: `move:${moveRequestId}`,
      actorId: move.requesterMemberId,
      occurredAt: move.createdAt.getTime(),
      watchingMemberIds: [],
      audience: [
        {
          memberId: move.partnerMemberId,
          reason: "moveRequested",
          tier: "needsYou",
          verb: "approve",
          target: null,
          readAt: null,
          repliedAt: null,
          request: { identity: `move:${moveRequestId}`, mode: "exact" },
        },
      ],
    } satisfies ActivitySignal,
  ];
});
