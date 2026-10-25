import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import {
  ACTIVE_NOTIFICATION_TEAM_MEMBER_WHERE,
  JOINED_TEAM_MEMBER_WHERE,
} from "#notifications/notificationRecipientEligibility";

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
        notificationPreference: "following",
      },
    },
  }) satisfies Prisma.TeamMemberWhereInput;

const participatesInPost = (postId: string) =>
  ({
    member: {
      actor: {
        OR: [
          { posts: { some: { id: postId } } },
          { comments: { some: { ...PUBLISHED_COMMENT, postId } } },
        ],
      },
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
          { notificationMode: "all", ...JOINED_TEAM_MEMBER_WHERE },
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
