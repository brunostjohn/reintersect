import { error, t } from "elysia";
import { createElysia } from "./elysia";
import { db } from "@/db";
import { getFile } from "@/fs";
import { posthog } from "@/posthog";

const postInTeamWithMemberIdAndSlug = (postId: string, slug: string, id: string) => ({
  id: postId,
  team: {
    slug,
    members: {
      some: {
        member: {
          id,
        },
      },
    },
  },
});

export const teamMessageBoardPostCommentHandle = createElysia({
  guardOrg: true,
  guardUser: true,
})
  .post(
    "/team/:slug/messageBoardPost/:postId/comment",
    async ({ params: { slug, postId }, body: { content, repliesToId }, member, org, user }) => {
      const { id } = member;
      const { result: post } = await db.teamMessageBoardPost.findUnique({
        where: {
          ...postInTeamWithMemberIdAndSlug(postId, slug, id),
        },
      });

      if (!post) {
        return error(404, "Post not found");
      }

      const { result: comment } = await db.teamMessageBoardPostComment.create({
        data: {
          content,
          postId,
          authorId: id,
          repliesToId,
        },
        include: {
          author: {
            include: {
              user: true,
            },
          },
        },
        uncache: {
          uncacheKeys: [
            `teamMessageBoardPostCommentGroupBy:${postId}`,
            `teamMessageBoardPostCommentCount:${postId}`,
          ],
          hasPattern: true,
        },
      });

      comment.author.user.imageUrl = comment.author.user.image
        ? getFile({ key: comment.author.user.image })
        : null;

      posthog.capture({
        distinctId: user.id,
        event: "message_board_post_comment_created",
        groups: {
          company: org.id,
          team: slug,
          postId: post.id,
          commentId: comment.id,
        },
      });

      return comment;
    },
    {
      params: t.Object({ slug: t.String(), postId: t.String() }),
      body: t.Object({
        content: t.Any(),
        repliesToId: t.Optional(t.String()),
      }),
    }
  )
  .get(
    "/team/:slug/messageBoardPost/:postId/comment/:commentId",
    async ({ params: { slug, postId, commentId }, member }) => {
      const { id } = member;
      const { result: comment } = await db.teamMessageBoardPostComment.findUnique({
        where: {
          ...postInTeamWithMemberIdAndSlug(postId, slug, id),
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
        return error(404, "Comment not found");
      }

      return comment;
    },
    {
      params: t.Object({ slug: t.String(), postId: t.String(), commentId: t.String() }),
    }
  )
  .get(
    "/team/:slug/messageBoardPost/:postId/infiniteComments",
    async ({ params: { postId, slug }, member: { id }, query: { cursor, limit } }) => {
      const { result: comments } = await db.teamMessageBoardPostComment.findMany({
        where: {
          post: {
            ...postInTeamWithMemberIdAndSlug(postId, slug, id),
          },
          repliesToId: null,
        },
        orderBy: {
          createdAt: "desc",
        },
        take: limit + 1,
        cursor: cursor ? { id: cursor } : undefined,
        include: {
          author: {
            include: {
              user: true,
            },
          },
        },
      });

      comments.forEach((comment) => {
        comment.author.user.imageUrl = comment.author.user.image
          ? getFile({ key: comment.author.user.image })
          : null;
      });

      let nextCursor: typeof cursor | undefined;
      if (comments.length > limit) {
        const nextItem = comments.pop();
        nextCursor = nextItem!.id;
      }

      return { comments, nextCursor };
    },
    {
      params: t.Object({ slug: t.String(), postId: t.String() }),
      query: t.Object({
        cursor: t.Optional(t.String()),
        limit: t.Number({ min: 1, max: 100, default: 10 }),
      }),
    }
  )
  .delete(
    "/team/:slug/messageBoardPost/:postId/comment/:commentId",
    async ({ params: { slug, postId, commentId }, user, org }) => {
      const { id } = user;
      const { result: comment } = await db.teamMessageBoardPostComment.delete({
        where: {
          id: commentId,
          author: {
            userId: id,
          },
        },
        uncache: {
          uncacheKeys: [
            `teamMessageBoardPostCommentGroupBy:${postId}`,
            `teamMessageBoardPostCommentCount:${postId}`,
          ],
          hasPattern: true,
        },
      });

      posthog.capture({
        distinctId: user.id,
        event: "message_board_post_comment_deleted",
        groups: {
          company: org.id,
          team: slug,
          postId,
          commentId,
        },
      });

      return comment;
    },
    {
      params: t.Object({ slug: t.String(), postId: t.String(), commentId: t.String() }),
    }
  );
