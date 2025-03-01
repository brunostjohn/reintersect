import { t } from "elysia";
import { createElysia } from "./elysia";
import { db } from "@/db";

const teamWithMemberIdAndSlug = (slug: string, id: string) => ({
  slug,
  members: {
    some: {
      member: {
        id,
      },
    },
  },
});

export const teamMessageBoardPostHandle = createElysia({
  tags: ["Team", "MessageBoardPost"],
  guardOrg: true,
  guardUser: true,
})
  .get(
    "/team/:slug/infiniteMessageBoardPost",
    async ({ query: { limit: queryLimit, cursor }, params: { slug }, member: { id } }) => {
      const team = await db.team.findFirst({
        where: teamWithMemberIdAndSlug(slug, id),
      });

      if (!team) {
        throw new Error("Team not found");
      }

      const limit = queryLimit ?? 50;

      const posts = await db.teamMessageBoardPost.findMany({
        where: { team: teamWithMemberIdAndSlug(slug, id) },
        include: {
          author: {
            include: {
              user: true,
            },
          },
        },
        orderBy: {
          createdAt: "desc",
        },
        take: limit + 1,
        cursor: cursor ? { id: cursor } : undefined,
      });

      let nextCursor: typeof cursor | undefined;
      if (posts.length > limit) {
        const nextItem = posts.pop();
        nextCursor = nextItem!.id;
      }

      return { posts, nextCursor };
    },
    {
      params: t.Object({
        slug: t.String(),
      }),
      query: t.Object({
        limit: t.Optional(t.Number({ min: 1, max: 100 })),
        cursor: t.Optional(t.String({})),
        // direction: t.Union([t.Const("forward"), t.Const("backward")]),
      }),
    }
  )
  .get("/team/:slug/messageBoardPost/:postId", async () => {}, {
    params: t.Object({
      slug: t.String(),
      postId: t.String(),
    }),
  })
  .post(
    "/team/:slug/messageBoardPost",
    async ({ body: { title, content }, member, params: { slug } }) => {
      const team = await db.team.findFirst({
        where: {
          slug,
        },
      });

      if (!team) {
        throw new Error("Team not found");
      }

      const post = await db.teamMessageBoardPost.create({
        data: {
          title,
          content,
          team: {
            connect: {
              id: team.id,
            },
          },
          author: {
            connect: {
              id: member.id,
            },
          },
        },
        include: {
          author: {
            include: {
              user: true,
            },
          },
        },
      });

      return post;
    },
    {
      params: t.Object({
        slug: t.String(),
      }),
      body: t.Object({
        title: t.String(),
        content: t.Any(),
      }),
    }
  )
  .delete("/team/:slug/messageBoardPost/:postId", async () => {}, {
    params: t.Object({
      slug: t.String(),
      postId: t.String(),
    }),
  })
  .patch("/team/:slug/messageBoardPost/:postId", async () => {}, {
    params: t.Object({
      slug: t.String(),
      postId: t.String(),
    }),
  });
