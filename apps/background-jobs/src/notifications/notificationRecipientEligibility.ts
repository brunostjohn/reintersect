import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, pipe } from "effect";
import { activeNotificationMuteWhere } from "#lib/notifications/notificationMute";

export const ACTIVE_NOTIFICATION_TEAM_MEMBER_WHERE = {
  disabled: false,
  member: {
    deactivated: false,
    user: {
      firstName: { not: null },
      lastName: { not: null },
    },
  },
} satisfies Prisma.TeamMemberWhereInput;

export const JOINED_TEAM_MEMBER_WHERE = {
  joinedAt: { not: null },
} satisfies Prisma.TeamMemberWhereInput;

export const activeUnmutedNotificationTeamMemberWhere = (now: Date) =>
  ({
    ...ACTIVE_NOTIFICATION_TEAM_MEMBER_WHERE,
    NOT: activeNotificationMuteWhere(now),
  }) satisfies Prisma.TeamMemberWhereInput;

interface FilterCircleNotificationAlertRecipientsOptions {
  memberIds: readonly string[];
  teamId: string;
}

export const filterCircleNotificationAlertRecipients = Effect.fn(
  "NotificationRecipient.filterCircleNotificationAlertRecipients",
)(function* ({ memberIds, teamId }: FilterCircleNotificationAlertRecipientsOptions) {
  const db = yield* PrismaService;

  if (memberIds.length === 0) return [];

  const now = yield* Clock.currentTimeMillis;
  const members = yield* db.teamMember.findMany({
    where: {
      ...activeUnmutedNotificationTeamMemberWhere(new Date(now)),
      memberId: { in: Array.fromIterable(memberIds) },
      teamId,
    },
    select: { memberId: true },
  });

  return pipe(
    members,
    Array.map(({ memberId }) => memberId),
  );
});
