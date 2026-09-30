import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, HashSet, Option, pipe } from "effect";
import { activeUnmutedNotificationTeamMemberWhere } from "#notifications/notificationRecipientEligibility";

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
      OR: [{ notificationMode: "all" }, postFollow],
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
