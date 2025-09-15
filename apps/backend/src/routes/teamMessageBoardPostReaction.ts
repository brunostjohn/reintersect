import { t } from "elysia";
import { createElysia } from "./elysia";
import { db, redis } from "@/db";
import { getFile } from "@/fs";
import SuperJSON from "superjson";
import { getPost } from "./teamMessageBoardPost";

export const getComment = async (commentId: string) => {
  const { result: comment } = await db.teamMessageBoardPostComment.findUnique({
    where: {
      id: commentId,
    },
    include: {
      author: {
        include: {
          user: true,
        },
      },
    },
  });

  if (!comment) {
    throw new Error("Comment not found");
  }

  const { result: reactions } = await db.teamMessageBoardPostCommentReaction.groupBy({
    by: ["emoji"],
    where: {
      commentId: comment.id,
    },
    _count: {
      emoji: true,
    },
    orderBy: {
      _count: {
        emoji: "desc",
      },
    },
    cache: {
      ttl: 60 * 60,
      key: `teamMessageBoardPostCommentReactionGroupBy::${comment.id}`,
    },
  });

  const reactionUsers = await Promise.all(
    reactions.map(async (reaction) => {
      const { result: reactionWithUsers } = await db.teamMessageBoardPostCommentReaction.findMany({
        where: {
          emoji: reaction.emoji,
          commentId: comment.id,
        },
        select: {
          emoji: true,
          createdByMember: {
            include: {
              member: {
                include: {
                  user: true,
                },
              },
            },
          },
        },
        cache: {
          ttl: 60 * 60,
          key: `teamMessageBoardPostCommentReactionFindMany::${comment.id}::${reaction.emoji}`,
        },
      });

      return {
        emoji: reaction.emoji,
        count: reaction._count.emoji,
        users: reactionWithUsers.map((reaction) => {
          reaction.createdByMember.member.user.imageUrl = reaction.createdByMember.member.user.image
            ? getFile({ key: reaction.createdByMember.member.user.image })
            : null;

          return reaction.createdByMember.member.user;
        }),
      };
    })
  );

  return {
    ...comment,
    reactions: reactionUsers,
  };
};

export const teamMessageBoardPostReactionHandle = createElysia({
  guardOrg: true,
  guardUser: true,
  detail: { tags: ["Team", "MessageBoardPost", "Reaction"] },
})
  .post(
    "/team/:slug/messageBoardPost/:postId/reaction",
    async ({ params: { postId, slug }, body: { emoji }, member }) => {
      const { result: count } = await db.teamMessageBoardPostReaction.count({
        where: {
          postId,
          emoji,
          createdByMemberId: member.id,
        },
      });

      if (count > 0) {
        return;
      }

      const { result: reaction } = await db.teamMessageBoardPostReaction.create({
        data: {
          emoji,
          createdByMemberId: member.id,
          postId,
        },
        uncache: {
          uncacheKeys: [
            `teamMessageBoardPostReactionGroupBy::${postId}`,
            `teamMessageBoardPostReactionGroupBy::${postId}::${emoji}`,
          ],
        },
      });

      const post = await getPost(postId, slug, member.id);
      await redis.publish(
        `reintersect::team::${post.teamId}::messageBoardPost`,
        SuperJSON.stringify({ type: "update", post })
      );

      return reaction;
    },
    {
      params: t.Object({
        slug: t.String(),
        postId: t.String(),
      }),
      body: t.Object({
        emoji: t.String(),
      }),
    }
  )
  .delete(
    "/team/:slug/messageBoardPost/:postId/reaction",
    async ({ params: { postId, slug }, body: { emoji }, member }) => {
      const {
        result: [reaction],
      } = await db.teamMessageBoardPostReaction.findMany({
        where: {
          postId,
          emoji,
          createdByMemberId: member.id,
        },
      });

      if (!reaction) {
        return;
      }

      await db.teamMessageBoardPostReaction.delete({
        where: {
          id: reaction.id,
        },
        uncache: {
          uncacheKeys: [
            `teamMessageBoardPostReactionGroupBy::${postId}`,
            `teamMessageBoardPostReactionGroupBy::${postId}::${emoji}`,
          ],
        },
      });

      const post = await getPost(postId, slug, member.id);
      await redis.publish(
        `reintersect::team::${post.teamId}::messageBoardPost`,
        SuperJSON.stringify({ type: "update", post })
      );

      return { success: true };
    },
    {
      params: t.Object({
        slug: t.String(),
        postId: t.String(),
      }),
      body: t.Object({
        emoji: t.String(),
      }),
    }
  )
  .post(
    "/team/:slug/messageBoardPost/:postId/comment/:commentId/reaction",
    async ({ body: { emoji }, params: { slug, postId, commentId }, member }) => {
      const { result: teamMember } = await db.teamMember.findFirst({
        where: {
          memberId: member.id,
          team: {
            slug,
          },
        },
      });

      if (!teamMember) {
        return new Response("Team member not found", { status: 404 });
      }

      const { result: count } = await db.teamMessageBoardPostCommentReaction.count({
        where: {
          commentId,
          emoji,
          createdByMemberId: teamMember.id,
        },
      });

      if (count > 0) {
        return;
      }

      const { result: reaction } = await db.teamMessageBoardPostCommentReaction.create({
        data: {
          emoji,
          createdByMemberId: teamMember.id,
          commentId,
        },
        uncache: {
          uncacheKeys: [
            `teamMessageBoardPostCommentReactionGroupBy::${commentId}`,
            `teamMessageBoardPostCommentReactionFindMany::${commentId}::${emoji}`,
          ],
        },
      });

      await redis.publish(
        `reintersect::teamMessageBoardPostComment::${postId}`,
        SuperJSON.stringify({
          type: "updateComment",
          comment: await getComment(commentId),
        })
      );

      return reaction;
    },
    {
      params: t.Object({
        slug: t.String(),
        postId: t.String(),
        commentId: t.String(),
      }),
      body: t.Object({
        emoji: t.String(),
      }),
    }
  )
  .delete(
    "/team/:slug/messageBoardPost/:postId/comment/:commentId/reaction",
    async ({ params: { slug, postId, commentId }, body: { emoji }, member }) => {
      const { result: teamMember } = await db.teamMember.findFirst({
        where: {
          memberId: member.id,
          team: {
            slug,
          },
        },
      });

      if (!teamMember) {
        return new Response("Team member not found", { status: 404 });
      }

      const { result: reaction } = await db.teamMessageBoardPostCommentReaction.findFirst({
        where: {
          commentId,
          emoji,
          createdByMemberId: teamMember.id,
        },
      });

      if (!reaction) {
        return;
      }

      await db.teamMessageBoardPostCommentReaction.delete({
        where: {
          id: reaction.id,
        },
        uncache: {
          uncacheKeys: [
            `teamMessageBoardPostCommentReactionGroupBy::${commentId}`,
            `teamMessageBoardPostCommentReactionFindMany::${commentId}::${emoji}`,
          ],
        },
      });

      await redis.publish(
        `reintersect::teamMessageBoardPostComment::${postId}`,
        SuperJSON.stringify({
          type: "updateComment",
          comment: await getComment(commentId),
        })
      );

      return { success: true };
    },
    {
      params: t.Object({
        slug: t.String(),
        postId: t.String(),
        commentId: t.String(),
      }),
      body: t.Object({
        emoji: t.String(),
      }),
    }
  );
