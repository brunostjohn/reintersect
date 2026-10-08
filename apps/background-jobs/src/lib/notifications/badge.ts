import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";

export type PushBadgeDefinition = number | "unread-count";

export interface MemberBadgeCount {
  readonly memberId: string;
  readonly count: number;
}

export interface MemberUser {
  readonly memberId: string;
  readonly userId: string;
}

export const mergeBadgeCounts = (
  notifiedMembers: readonly MemberUser[],
  countedMembers: readonly MemberUser[],
  unreadNotificationCounts: readonly MemberBadgeCount[],
  unreadDmCounts: readonly MemberBadgeCount[],
): Map<string, number> => {
  const userIdByMemberId = new Map(
    countedMembers.map(({ memberId, userId }) => [memberId, userId]),
  );

  const totalsByUserId = new Map<string, number>();
  for (const { memberId, count } of [...unreadNotificationCounts, ...unreadDmCounts]) {
    const userId = userIdByMemberId.get(memberId);
    if (userId === undefined) continue;
    totalsByUserId.set(userId, (totalsByUserId.get(userId) ?? 0) + count);
  }

  return new Map(
    notifiedMembers.map(({ memberId, userId }) => [memberId, totalsByUserId.get(userId) ?? 0]),
  );
};

export const resolveBadgeCounts = Effect.fn("notifications.resolveBadgeCounts")(function* (
  memberIds: readonly string[],
) {
  if (memberIds.length === 0) return new Map<string, number>();

  const db = yield* PrismaService;

  const notifiedMembers = yield* db.member.findMany({
    select: { id: true, userId: true },
    where: { id: { in: [...memberIds] } },
  });
  if (notifiedMembers.length === 0) return new Map<string, number>();

  const userIds = [...new Set(notifiedMembers.map(({ userId }) => userId))];
  const countedMembers = yield* db.member.findMany({
    select: { id: true, userId: true },
    where: { deactivated: false, userId: { in: userIds } },
  });
  const countedMemberIds = countedMembers.map(({ id }) => id);

  const [notificationGroups, dmGroups] = yield* Effect.all([
    db.notification.groupBy({
      _count: { _all: true },
      by: ["memberId"],
      where: { isArchived: false, isRead: false, memberId: { in: countedMemberIds } },
    }),
    db.memberChatConversation.groupBy({
      _sum: { unreadCount: true },
      by: ["toMemberId"],
      where: { toMemberId: { in: countedMemberIds } },
    }),
  ]);

  return mergeBadgeCounts(
    notifiedMembers.map(({ id, userId }) => ({ memberId: id, userId })),
    countedMembers.map(({ id, userId }) => ({ memberId: id, userId })),
    notificationGroups.map(({ memberId, _count }) => ({ count: _count._all, memberId })),
    dmGroups.map(({ toMemberId, _sum }) => ({
      count: _sum.unreadCount ?? 0,
      memberId: toMemberId,
    })),
  );
});
