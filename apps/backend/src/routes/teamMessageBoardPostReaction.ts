import { error, t } from "elysia";
import { createElysia } from "./elysia";
import { db, redis } from "@/db";
import { getFile } from "@/fs";
import SuperJSON from "superjson";
import { teamWithMemberIdAndSlug } from "./teamMessageBoardPost";

export const teamMessageBoardPostReactionHandle = createElysia({
  guardOrg: true,
  guardUser: true,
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

      const post = await db.$transaction(async (tx) => {
        const { result: post } = await tx.teamMessageBoardPost.findFirst({
          where: { id: postId, team: teamWithMemberIdAndSlug(slug, member.id) },
          include: {
            author: {
              include: {
                user: true,
              },
            },
          },
        });

        if (!post) {
          throw error(404, "Post not found");
        }

        const { result: commentCount } = await tx.teamMessageBoardPostComment.count({
          where: {
            postId,
          },
          cache: {
            ttl: 60 * 60,
            key: `teamMessageBoardPostCommentCount::${postId}`,
          },
        });

        const highCommenters = await tx.teamMessageBoardPostComment.groupBy({
          by: ["authorId"],
          where: {
            postId,
          },
          _count: {
            authorId: true,
          },
          take: 3,
          orderBy: {
            _count: {
              authorId: "desc",
            },
          },
          cache: {
            ttl: 60 * 60,
            key: `teamMessageBoardPostCommentGroupBy::${postId}`,
          },
        });

        const authors = await Promise.all(
          highCommenters.result.map(async (comment) => {
            const { result: author } = await tx.user.findFirst({
              where: {
                members: {
                  some: {
                    id: comment.authorId,
                  },
                },
              },
              select: {
                firstName: true,
                lastName: true,
                image: true,
                id: true,
              },
              cache: {
                ttl: 60 * 60,
                key: `teamMessageBoardPostCommentGroupBy::${postId}::${comment.authorId}::author`,
              },
            });

            if (!author) {
              throw error(404, "Author not found");
            }

            author.image = author.image ? getFile({ key: author.image }) : null;

            return author;
          })
        );

        const { result: reactions } = await tx.teamMessageBoardPostReaction.groupBy({
          by: ["emoji"],
          where: {
            postId: post.id,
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
            key: `teamMessageBoardPostReactionGroupBy::${post.id}`,
          },
        });

        const reactionUsers = await Promise.all(
          reactions.map(async (reaction) => {
            const { result: reactionWithUsers } = await tx.teamMessageBoardPostReaction.findMany({
              where: {
                emoji: reaction.emoji,
                postId: post.id,
              },
              select: {
                emoji: true,
                createdByMember: {
                  include: {
                    user: true,
                  },
                },
              },
              cache: {
                ttl: 60 * 60,
                key: `teamMessageBoardPostReactionGroupBy::${post.id}::${reaction.emoji}`,
              },
            });

            return {
              emoji: reaction.emoji,
              users: reactionWithUsers.map((reaction) => {
                reaction.createdByMember.user.imageUrl = reaction.createdByMember.user.image
                  ? getFile({ key: reaction.createdByMember.user.image })
                  : null;

                return reaction;
              }),
            };
          })
        );

        const reactionsWithUsers = reactions.map((reaction) => {
          return {
            ...reaction,
            users: reactionUsers.find((reactionUser) => reactionUser.emoji === reaction.emoji)
              ?.users,
          };
        });

        return { ...post, highCommenters: authors, commentCount, reactions: reactionsWithUsers };
      });

      post.author.user.imageUrl = post.author.user.image
        ? getFile({ key: post.author.user.image })
        : null;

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
    async ({ params: { postId }, body: { emoji }, member }) => {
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
        return error(404, "Team member not found");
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
            `teamMessageBoardPostCommentReactionGroupBy::${commentId}::${emoji}`,
          ],
        },
      });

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
        return error(404, "Team member not found");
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
            `teamMessageBoardPostCommentReactionGroupBy::${commentId}::${emoji}`,
          ],
        },
      });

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
