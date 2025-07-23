import { t } from "elysia";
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
  .post("/team/:slug/messageBoardPost/:postId/comment/:commentId/reaction", async () => {}, {
    params: t.Object({
      slug: t.String(),
      postId: t.String(),
      commentId: t.String(),
    }),
    body: t.Object({
      emoji: t.String(),
    }),
  });
