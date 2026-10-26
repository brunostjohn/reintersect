import type {
  ActivityReason,
  ActivityTier,
  ActivityVerb,
  CallJoinSignalSchema,
  CallNoticeSignalSchema,
} from "@reintersect/effect/schema";
import type { ActivitySignalBuilderInput } from "#activity/notificationSignals";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option, Record } from "effect";
import { loadActivityFacts } from "#lib/notifications/activityFacts";
import { contextOfFacts } from "./conversation";

type CallSubjectRule = "caller" | "partnerOrCall" | "call";

type CallJoinSignal = typeof CallJoinSignalSchema.Type;

type CallNoticeSignal = typeof CallNoticeSignalSchema.Type;

const CALL_SELECT = {
  id: true,
  organizationId: true,
  teamId: true,
  createdById: true,
  dmMemberAId: true,
  dmMemberBId: true,
  createdAt: true,
  startedAt: true,
  scheduledFor: true,
  scheduleSequence: true,
  transcriptVersion: true,
} as const;

interface CallRow {
  readonly id: string;
  readonly organizationId: string;
  readonly teamId: string | null;
  readonly createdById: string;
  readonly dmMemberAId: string | null;
  readonly dmMemberBId: string | null;
}

const loadCall = (callId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.call.findUnique({ where: { id: callId }, select: CALL_SELECT }),
  );

const pairPartnerOf = ({ dmMemberAId, dmMemberBId }: CallRow, memberId: string) =>
  Option.fromNullable(memberId === dmMemberAId ? dmMemberBId : dmMemberAId);

const subjectFor = (rule: CallSubjectRule, call: CallRow, memberId: string) => {
  const callSubject = { kind: "call" as const, id: call.id };

  if (rule === "caller") return { kind: "dm" as const, id: call.createdById };

  if (rule === "call" || call.teamId !== null) return callSubject;

  return Option.match(pairPartnerOf(call, memberId), {
    onNone: () => callSubject,
    onSome: (partnerId) => ({ kind: "dm" as const, id: partnerId }),
  });
};

interface SubjectGroupsOptions {
  readonly call: CallRow;
  readonly memberIds: ReadonlyArray<string>;
  readonly rule: CallSubjectRule;
}

const subjectGroups = ({ call, memberIds, rule }: SubjectGroupsOptions) =>
  Array.map(
    Record.values(
      Array.groupBy(memberIds, (memberId) => {
        const { kind, id } = subjectFor(rule, call, memberId);

        return `${kind}:${id}`;
      }),
    ),
    (members) => ({ subject: subjectFor(rule, call, members[0]), members }),
  );

interface CallPlacement {
  readonly reason: ActivityReason;
  readonly tier: ActivityTier;
  readonly verb: ActivityVerb;
}

interface CallOccurrence {
  readonly occurrenceKey: string;
  readonly actorId: string | null;
  readonly occurredAt: number;
}

interface JoinSignalsOptions extends SubjectGroupsOptions, CallOccurrence {
  readonly kind: CallJoinSignal["kind"];
  readonly placementOf: (memberId: string) => CallPlacement;
  readonly requestIdentity: string;
}

const joinSignals = Effect.fn("activity.signals.callJoin")(function* ({
  kind,
  placementOf,
  requestIdentity,
  occurrenceKey,
  actorId,
  occurredAt,
  ...groups
}: JoinSignalsOptions) {
  const facts = yield* loadActivityFacts("call", { callId: groups.call.id });

  return Array.map(
    subjectGroups(groups),
    ({ subject, members }): CallJoinSignal => ({
      kind,
      organizationId: groups.call.organizationId,
      context: contextOfFacts(facts),
      subject,
      occurrenceKey,
      actorId,
      occurredAt,
      watchingMemberIds: [],
      audience: Array.map(members, (memberId) => {
        const placement = placementOf(memberId);

        return {
          memberId,
          ...placement,
          target: groups.call.id,
          readAt: null,
          repliedAt: null,
          request:
            placement.tier === "needsYou" ? { identity: requestIdentity, mode: "exact" } : null,
        };
      }),
    }),
  );
});

interface NoticeSignalsOptions extends SubjectGroupsOptions, CallOccurrence {
  readonly kind: CallNoticeSignal["kind"];
  readonly placement: CallPlacement;
}

const noticeSignals = Effect.fn("activity.signals.callNotice")(function* ({
  kind,
  placement,
  occurrenceKey,
  actorId,
  occurredAt,
  ...groups
}: NoticeSignalsOptions) {
  const facts = yield* loadActivityFacts("call", { callId: groups.call.id });

  return Array.map(
    subjectGroups(groups),
    ({ subject, members }): CallNoticeSignal => ({
      kind,
      organizationId: groups.call.organizationId,
      context: contextOfFacts(facts),
      subject,
      occurrenceKey,
      actorId,
      occurredAt,
      watchingMemberIds: [],
      audience: Array.map(members, (memberId) => ({
        memberId,
        ...placement,
        target: groups.call.id,
        readAt: null,
      })),
    }),
  );
});

type LoadedCall = NonNullable<Effect.Effect.Success<ReturnType<typeof loadCall>>>;

const withCall = <A, E, R>(
  callId: string,
  build: (call: LoadedCall) => Effect.Effect<ReadonlyArray<A>, E, R>,
) =>
  Effect.flatMap(loadCall(callId), (call) =>
    call === null ? Effect.succeed<ReadonlyArray<A>>([]) : build(call),
  );

const LIVE: CallPlacement = { reason: "callLive", tier: "needsYou", verb: "join" };

export const callRingingSignals = ({
  payload: { callId },
  memberIds,
}: ActivitySignalBuilderInput<{ readonly callId: string }>) =>
  withCall(callId, (call) =>
    joinSignals({
      kind: "call-ringing",
      call,
      memberIds,
      rule: "caller",
      occurrenceKey: `call:${callId}:ringing`,
      requestIdentity: `call:${callId}:join`,
      actorId: call.createdById,
      occurredAt: call.createdAt.getTime(),
      placementOf: () => LIVE,
    }),
  );

export const callMissedSignals = ({
  payload: { callId },
  memberIds,
}: ActivitySignalBuilderInput<{ readonly callId: string }>) =>
  withCall(callId, (call) =>
    Effect.map(loadActivityFacts("call", { callId }), (facts) => [
      {
        kind: "call-missed" as const,
        organizationId: call.organizationId,
        context: contextOfFacts(facts),
        subject: { kind: "dm" as const, id: call.createdById },
        occurrenceKey: `call:${callId}:missed`,
        actorId: call.createdById,
        occurredAt: call.createdAt.getTime(),
        watchingMemberIds: [],
        audience: Array.map(memberIds, (memberId) => ({
          memberId,
          reason: "callMissed" as const,
          tier: "needsYou" as const,
          verb: "callBack" as const,
          target: callId,
          readAt: null,
          repliedAt: null,
          request: { identity: `call:${callId}:callBack`, mode: "conversational" as const },
        })),
      },
    ]),
  );

export const callStartedSignals = ({
  payload: { callId, startedByMemberId },
  memberIds,
}: ActivitySignalBuilderInput<{
  readonly callId: string;
  readonly startedByMemberId?: string | undefined;
}>) =>
  withCall(callId, (call) =>
    Effect.flatMap(loadActivityFacts("call", { callId }), ({ participantIds }) =>
      joinSignals({
        kind: "call-started",
        call,
        memberIds,
        rule: "partnerOrCall",
        occurrenceKey: `call:${callId}:live:${call.startedAt?.getTime() ?? call.createdAt.getTime()}`,
        requestIdentity: `call:${callId}:join`,
        actorId: startedByMemberId ?? null,
        occurredAt: call.startedAt?.getTime() ?? call.createdAt.getTime(),
        placementOf: (memberId) =>
          call.teamId === null ||
          Array.isEmptyReadonlyArray(participantIds) ||
          Array.contains(participantIds, memberId)
            ? LIVE
            : { ...LIVE, tier: "worthKnowing" },
      }),
    ),
  );

export const callScheduledSignals = ({
  payload: { callId },
  memberIds,
}: ActivitySignalBuilderInput<{ readonly callId: string }>) =>
  withCall(callId, (call) =>
    Effect.flatMap(Clock.currentTimeMillis, (now) =>
      noticeSignals({
        kind: "call-scheduled",
        call,
        memberIds,
        rule: "call",
        occurrenceKey: `call:${callId}:schedule:${call.scheduleSequence}`,
        actorId: call.createdById,
        occurredAt: now,
        placement: { reason: "callScheduled", tier: "worthKnowing", verb: "join" },
      }),
    ),
  );

export const callMovedSignals = ({
  payload: { callId, movedByMemberId, scheduleSequence },
  memberIds,
}: ActivitySignalBuilderInput<{
  readonly callId: string;
  readonly movedByMemberId: string;
  readonly scheduleSequence: number;
}>) =>
  withCall(callId, (call) =>
    noticeSignals({
      kind: "call-moved",
      call,
      memberIds,
      rule: "partnerOrCall",
      occurrenceKey: `call:${callId}:schedule:${scheduleSequence}`,
      actorId: movedByMemberId,
      occurredAt: call.scheduledFor?.getTime() ?? call.createdAt.getTime(),
      placement: { reason: "callMoved", tier: "worthKnowing", verb: "join" },
    }),
  );

export const callReminderSignals = ({
  payload: { callId, recipientMemberId },
  memberIds,
}: ActivitySignalBuilderInput<{
  readonly callId: string;
  readonly recipientMemberId?: string | undefined;
}>) =>
  withCall(callId, (call) => {
    const scheduledFor = call.scheduledFor?.getTime() ?? call.createdAt.getTime();

    return joinSignals({
      kind: "call-reminder",
      call,
      memberIds: recipientMemberId === undefined ? memberIds : [recipientMemberId],
      rule: "partnerOrCall",
      occurrenceKey: `call:${callId}:reminder:${scheduledFor}`,
      requestIdentity: `call:${callId}:join`,
      actorId: null,
      occurredAt: scheduledFor,
      placementOf: () => ({ reason: "callSoon", tier: "needsYou", verb: "join" }),
    });
  });

export const callNudgeSignals = ({
  payload: { callId, askedByMemberId },
  memberIds,
}: ActivitySignalBuilderInput<{
  readonly callId: string;
  readonly askedByMemberId?: string | null | undefined;
}>) =>
  withCall(callId, (call) =>
    Effect.flatMap(Clock.currentTimeMillis, (now) =>
      joinSignals({
        kind: "call-nudge",
        call,
        memberIds,
        rule: "call",
        occurrenceKey: `call:${callId}:nudge`,
        requestIdentity: `call:${callId}:join`,
        actorId: askedByMemberId ?? null,
        occurredAt: now,
        placementOf: () => LIVE,
      }),
    ),
  );

export const callRecapSendSignals = ({
  payload: { callId },
  memberIds,
}: ActivitySignalBuilderInput<{ readonly callId: string }>) =>
  withCall(callId, (call) =>
    Effect.flatMap(Clock.currentTimeMillis, (now) =>
      joinSignals({
        kind: "call-recap-send",
        call,
        memberIds,
        rule: "call",
        occurrenceKey: `call:${callId}:recap`,
        requestIdentity: `call:${callId}:recap`,
        actorId: null,
        occurredAt: now,
        placementOf: () => ({ reason: "callRecapToSend", tier: "needsYou", verb: "sendRecap" }),
      }),
    ),
  );

export const callSummaryReadySignals = ({
  payload: { callId },
  memberIds,
}: ActivitySignalBuilderInput<{ readonly callId: string }>) =>
  withCall(callId, (call) =>
    Effect.flatMap(Clock.currentTimeMillis, (now) =>
      noticeSignals({
        kind: "call-summary-ready",
        call,
        memberIds,
        rule: "call",
        occurrenceKey: `call:${callId}:summary:${call.transcriptVersion}`,
        actorId: null,
        occurredAt: now,
        placement: { reason: "callSummary", tier: "worthKnowing", verb: "readRecap" },
      }),
    ),
  );

type MirrorKind = "connect-call-started" | "connect-call-summary-ready";

const MIRROR_PLACEMENTS: Readonly<Record<MirrorKind, CallPlacement>> = {
  "connect-call-started": LIVE,
  "connect-call-summary-ready": { reason: "callSummary", tier: "worthKnowing", verb: "readRecap" },
};

const mirrorSignals = Effect.fn("activity.signals.callMirror")(function* (
  kind: MirrorKind,
  { payload: { mirrorId }, memberIds }: ActivitySignalBuilderInput<{ readonly mirrorId: string }>,
) {
  const db = yield* PrismaService;

  const mirror = yield* db.connectCallMirror.findUnique({
    where: { id: mirrorId },
    select: {
      teamId: true,
      postId: true,
      startedAt: true,
      summaryAt: true,
      createdAt: true,
      team: { select: { orgId: true } },
    },
  });

  if (mirror === null) return [];

  const facts = yield* loadActivityFacts("conversation", { postId: mirror.postId });
  const placement = MIRROR_PLACEMENTS[kind];
  const at =
    kind === "connect-call-started"
      ? (mirror.startedAt ?? mirror.createdAt).getTime()
      : (mirror.summaryAt ?? mirror.createdAt).getTime();
  const subject = { kind: "call" as const, id: mirrorId };
  const occurrenceKey =
    kind === "connect-call-started"
      ? `mirror:${mirrorId}:live:${at}`
      : `mirror:${mirrorId}:summary:${at}`;

  if (kind === "connect-call-summary-ready") {
    return [
      {
        kind,
        organizationId: mirror.team.orgId,
        context: contextOfFacts(facts),
        subject,
        occurrenceKey,
        actorId: null,
        occurredAt: at,
        watchingMemberIds: [],
        audience: Array.map(memberIds, (memberId) => ({
          memberId,
          ...placement,
          target: mirrorId,
          readAt: null,
        })),
      } satisfies CallNoticeSignal,
    ];
  }

  return [
    {
      kind,
      organizationId: mirror.team.orgId,
      context: contextOfFacts(facts),
      subject,
      occurrenceKey,
      actorId: null,
      occurredAt: at,
      watchingMemberIds: [],
      audience: Array.map(memberIds, (memberId) => ({
        memberId,
        ...placement,
        target: mirrorId,
        readAt: null,
        repliedAt: null,
        request: { identity: `mirror:${mirrorId}:join`, mode: "exact" as const },
      })),
    } satisfies CallJoinSignal,
  ];
});

export const connectCallStartedSignals = (
  input: ActivitySignalBuilderInput<{ readonly mirrorId: string }>,
) => mirrorSignals("connect-call-started", input);

export const connectCallSummaryReadySignals = (
  input: ActivitySignalBuilderInput<{ readonly mirrorId: string }>,
) => mirrorSignals("connect-call-summary-ready", input);
