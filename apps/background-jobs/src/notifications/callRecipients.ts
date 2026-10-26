import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { dmPartnerOf } from "@reintersect/effect/calls";
import { Array, Clock, Effect, HashSet, Option, pipe } from "effect";
import {
  activeUnmutedNotificationTeamMemberWhere,
  JOINED_TEAM_MEMBER_WHERE,
} from "#notifications/notificationRecipientEligibility";

interface ResolveCallConversationRecipientsOptions {
  actorId: string | undefined;
  callId: string;
  excludedMemberIds: readonly string[];
}

export const resolveCallConversationRecipients = Effect.fn(
  "CallNotification.resolveConversationRecipients",
)(function* ({ actorId, callId, excludedMemberIds }: ResolveCallConversationRecipientsOptions) {
  const db = yield* PrismaService;
  const now = yield* Clock.currentTimeMillis;

  const postForCall = { calls: { some: { id: callId } } };
  const postFollow = {
    postSubscriptions: { some: { post: postForCall, notificationPreference: "following" } },
  } satisfies Prisma.TeamMemberWhereInput;
  const postMute = {
    NOT: { postSubscriptions: { some: { post: postForCall, notificationPreference: "muted" } } },
  } satisfies Prisma.TeamMemberWhereInput;

  const members = yield* db.teamMember.findMany({
    where: {
      ...activeUnmutedNotificationTeamMemberWhere(new Date(now)),
      team: { calls: { some: { id: callId } } },
      OR: [{ notificationMode: "all", ...JOINED_TEAM_MEMBER_WHERE }, postFollow],
      AND: [postMute],
    },
    select: { memberId: true },
  });
  const excluded = pipe(
    HashSet.fromIterable(excludedMemberIds),
    HashSet.union(HashSet.fromIterable(Option.toArray(Option.fromNullable(actorId)))),
  );

  return pipe(
    members,
    Array.map(({ memberId }) => memberId),
    Array.filter((memberId) => !HashSet.has(excluded, memberId)),
    Array.dedupe,
  );
});

const CALL_ATTENDEE_WHERE = {
  memberId: { not: null },
  OR: [{ firstJoinedAt: { not: null } }, { kind: "voice" }],
} satisfies Prisma.CallParticipantWhereInput;

interface ResolveCallAttendeeRecipientsOptions {
  readonly callId: string;
  readonly excludedMemberIds: ReadonlyArray<string>;
}

export const resolveCallAttendeeRecipients = Effect.fn(
  "CallNotification.resolveAttendeeRecipients",
)(function* ({ callId, excludedMemberIds }: ResolveCallAttendeeRecipientsOptions) {
  const db = yield* PrismaService;
  const now = yield* Clock.currentTimeMillis;

  const postForCall = { calls: { some: { id: callId } } };
  const members = yield* db.teamMember.findMany({
    where: {
      ...activeUnmutedNotificationTeamMemberWhere(new Date(now)),
      team: { calls: { some: { id: callId } } },
      AND: [
        { member: { callParticipants: { some: { callId, ...CALL_ATTENDEE_WHERE } } } },
        {
          NOT: {
            postSubscriptions: { some: { post: postForCall, notificationPreference: "muted" } },
          },
        },
      ],
    },
    select: { memberId: true },
  });
  const excluded = HashSet.fromIterable(excludedMemberIds);

  return pipe(
    members,
    Array.map(({ memberId }) => memberId),
    Array.filter((memberId) => !HashSet.has(excluded, memberId)),
    Array.dedupe,
  );
});

interface ResolvePlannedPairPartnerOptions {
  actorId: string | undefined;
  callId: string;
}

export const resolvePlannedPairPartner = Effect.fn("CallNotification.resolvePlannedPairPartner")(
  function* ({ actorId, callId }: ResolvePlannedPairPartnerOptions) {
    const db = yield* PrismaService;

    if (actorId === undefined) return [];

    const call = yield* db.call.findFirst({
      where: { id: callId, teamId: null, scheduledFor: { not: null } },
      select: { dmMemberAId: true, dmMemberBId: true },
    });
    const partnerId = Option.flatMap(Option.fromNullable(call), (pairCall) =>
      dmPartnerOf({ call: pairCall, memberId: actorId }),
    );

    if (Option.isNone(partnerId)) return [];

    const active = yield* db.member.count({ where: { id: partnerId.value, deactivated: false } });

    return active > 0 ? [partnerId.value] : [];
  },
);

interface ResolveInvitedCallRecipientsOptions {
  callId: string;
  creator: "include" | "exclude";
  excludedMemberIds: readonly string[];
}

export const resolveInvitedCallRecipients = Effect.fn("CallNotification.resolveInvitedRecipients")(
  function* ({ callId, creator, excludedMemberIds }: ResolveInvitedCallRecipientsOptions) {
    const db = yield* PrismaService;

    const call = yield* db.call.findUnique({
      where: { id: callId },
      select: {
        createdById: true,
        createdBy: { select: { deactivated: true } },
        participants: {
          where: {
            invitedAt: { not: null },
            memberId: { not: null },
            member: { deactivated: false },
          },
          select: { memberId: true },
        },
      },
    });
    const excluded = HashSet.fromIterable(excludedMemberIds);

    return pipe(
      Option.fromNullable(call),
      Option.match({
        onNone: () => [],
        onSome: ({ createdById, createdBy, participants }) => {
          const invited = Array.filterMap(participants, ({ memberId }) =>
            Option.fromNullable(memberId),
          );
          const candidates =
            creator === "include" && !createdBy.deactivated
              ? Array.append(invited, createdById)
              : Array.filter(invited, (memberId) => memberId !== createdById);

          return pipe(
            candidates,
            Array.filter((memberId) => !HashSet.has(excluded, memberId)),
            Array.dedupe,
          );
        },
      }),
    );
  },
);
