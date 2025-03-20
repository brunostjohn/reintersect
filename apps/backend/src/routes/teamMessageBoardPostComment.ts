import { t } from "elysia";
import { createElysia } from "./elysia";
import { db } from "@/db";
import { getFile } from "@/fs";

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
    async ({ params: { slug, postId }, body: { content, repliesToId }, member }) => {
      const { id } = member;
      const post = await db.teamMessageBoardPost.findUnique({
        where: {
          ...postInTeamWithMemberIdAndSlug(postId, slug, id),
        },
      });

      if (!post) {
        return new Response("Post not found", { status: 404 });
      }

      const comment = await db.teamMessageBoardPostComment.create({
        data: {
          content,
          postId,
          authorId: id,
          repliesToId,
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
      const comment = await db.teamMessageBoardPostComment.findUnique({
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
        return new Response("Comment not found", { status: 404 });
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
      const comments = await db.teamMessageBoardPostComment.findMany({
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
        // eslint-disable-next-line no-param-reassign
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
  );
