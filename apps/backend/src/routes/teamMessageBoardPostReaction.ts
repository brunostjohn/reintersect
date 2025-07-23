import { error, t } from "elysia";
import { createElysia } from "./elysia";
import { db } from "@/db";

export const teamMessageBoardPostReactionHandle = createElysia({
  guardOrg: true,
  guardUser: true,
})
  .post(
    "/team/:slug/messageBoardPost/:postId/reaction",
    async ({ params: { postId }, body: { emoji }, member }) => {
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
