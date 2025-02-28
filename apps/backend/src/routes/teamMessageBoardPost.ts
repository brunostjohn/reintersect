import { t } from "elysia";
import { createElysia } from "./elysia";
import { db } from "@/db";

export const teamMessageBoardPostHandle = createElysia({
  tags: ["Team", "MessageBoardPost"],
  guardOrg: true,
  guardUser: true,
})
  .get("/team/:slug/messageBoardPost", async () => {}, {
    params: t.Object({
      slug: t.String(),
    }),
  })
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
