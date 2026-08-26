import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { ACTIVE_NOTIFICATION_TEAM_MEMBER_WHERE } from "#notifications/notificationRecipientEligibility";

interface GetPostUnreadActivityTeamMemberIdsOptions {
  actorId: string;
  mentionedMemberIds: readonly string[];
  postId: string;
  teamId: string;
}

const followsPost = (postId: string) =>
  ({
    postSubscriptions: {
      some: {
        postId,
        OR: [
          { notificationPreference: "following" },
          { notificationPreference: null, receiveNotifications: true },
        ],
      },
    },
  }) satisfies Prisma.TeamMemberWhereInput;

const participatesInPost = (postId: string) =>
  ({
    member: {
      OR: [
        { teamMessageBoardPost: { some: { id: postId } } },
        { teamMessageBoardPostComment: { some: { postId } } },
      ],
    },
  }) satisfies Prisma.TeamMemberWhereInput;

export const getPostUnreadActivityTeamMemberIds = Effect.fn("PostUnreadActivity.getTeamMemberIds")(
  function* ({
    actorId,
    mentionedMemberIds,
    postId,
    teamId,
  }: GetPostUnreadActivityTeamMemberIdsOptions) {
    const db = yield* PrismaService;

    const teamMembers = yield* db.teamMember.findMany({
      where: {
        ...ACTIVE_NOTIFICATION_TEAM_MEMBER_WHERE,
        memberId: { not: actorId },
        teamId,
        OR: [
          { notificationMode: "all" },
          followsPost(postId),
          participatesInPost(postId),
          { memberId: { in: Array.fromIterable(mentionedMemberIds) } },
        ],
      },
      select: { id: true },
    });

    return teamMembers.map(({ id }) => id);
  },
);
