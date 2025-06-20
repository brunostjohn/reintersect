import { t } from "elysia";
import SuperJSON from "superjson";
import { createElysia } from "./elysia";
import { createRedis, db, redis } from "@/db";
import { log } from "@/log";
import { getFile } from "@/fs";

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
  .ws("/team/:slug/listenMessageBoardPost", {
    params: t.Object({ slug: t.String() }),
    open: async (ws) => {
      const { slug } = ws.data.params;
      const { id } = ws.data.member;

      const team = await db.team.findFirst({
        where: {
          slug,
        },
      });

      if (!team) {
        ws.send({ error: "Team not found" });
        ws.close();
        return;
      }

      const posts = await db.teamMessageBoardPost.findMany({
        where: { team: teamWithMemberIdAndSlug(slug, id) },
      });

      if (!posts) {
        ws.send({ error: "No posts found" });
        ws.close();
        return;
      }

      const subRedis = createRedis();
      await subRedis.subscribe(`reintersect::team::${team.id}::messageBoardPost`, (err) => {
        if (err) {
          ws.send({ error: err.message });
          ws.close();
        }
      });

      subRedis.on("message", (channel, message) => {
        if (channel === `reintersect::team::${team.id}::messageBoardPost`) {
          ws.send({ message });
        }
      });

      // @ts-expect-error - we're doing some bullshit, it's fine
      ws.data.subRedis = subRedis;

      log.debug("team message board post ws opened", { slug, id });
    },
    close: async (ws) => {
      const { slug } = ws.data.params;

      const team = await db.team.findFirst({
        where: {
          slug,
        },
      });

      if (!team) {
        ws.send({ error: "Team not found" });
        ws.close();
        return;
      }

      // @ts-expect-error - we're doing some bullshit, it's fine
      if (!ws.data.subRedis) {
        ws.send({ error: "unrecoverable" });
        ws.close();
        return;
      }

      // @ts-expect-error - we're doing some bullshit, it's fine
      await ws.data.subRedis.unsubscribe(`reintersect::team::${team.id}::messageBoardPost`);
      // @ts-expect-error - we're doing some bullshit, it's fine
      ws.data.subRedis.off("message", (channel, message) => {
        if (channel === `reintersect::team::${team.id}::messageBoardPost`) {
          ws.send({ message });
        }
      });
      // @ts-expect-error - we're doing some bullshit, it's fine
      await ws.data.subRedis.quit();
      log.debug("team message board post ws closed", { slug });
    },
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

      posts.forEach((post) => {
        post.author.user.imageUrl = post.author.user.image
          ? getFile({ key: post.author.user.image })
          : null;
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
  .get(
    "/team/:slug/messageBoardPost/:postId",
    async ({ params: { slug, postId }, member: { id } }) => {
      const team = await db.team.findFirst({
        where: teamWithMemberIdAndSlug(slug, id),
      });

      if (!team) {
        throw new Error("Team not found");
      }

      const post = await db.teamMessageBoardPost.findFirst({
        where: { id: postId, team: teamWithMemberIdAndSlug(slug, id) },
        include: {
          author: {
            include: {
              user: true,
            },
          },
        },
      });

      if (!post) {
        throw new Error("Post not found");
      }

      return post;
    },
    {
      params: t.Object({
        slug: t.String(),
        postId: t.String(),
      }),
    }
  )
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

      post.author.user.imageUrl = post.author.user.image
        ? getFile({ key: post.author.user.image })
        : null;

      redis.publish(
        `reintersect::team::${team.id}::messageBoardPost`,
        SuperJSON.stringify({ type: "create", post })
      );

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
  .delete(
    "/team/:slug/messageBoardPost/:postId",
    async ({ params: { slug, postId }, member: { id } }) => {
      const team = await db.team.findFirst({
        where: {
          slug,
        },
      });

      if (!team) {
        throw new Error("Team not found");
      }

      await db.teamMessageBoardPost.delete({
        where: { id: postId, team: teamWithMemberIdAndSlug(slug, id) },
      });

      redis.publish(
        `reintersect::team::${team.id}::messageBoardPost`,
        SuperJSON.stringify({ type: "delete", postId })
      );
    },
    {
      params: t.Object({
        slug: t.String(),
        postId: t.String(),
      }),
      body: t.Object({}),
    }
  )
  .patch(
    "/team/:slug/messageBoardPost/:postId",
    async ({ params: { slug, postId }, body: { title, content }, member: { id } }) => {
      const team = await db.team.findFirst({
        where: {
          slug,
        },
      });

      if (!team) {
        throw new Error("Team not found");
      }

      const post = await db.teamMessageBoardPost.update({
        where: { id: postId, team: teamWithMemberIdAndSlug(slug, id) },
        data: { title, content },
      });

      redis.publish(
        `reintersect::team::${team.id}::messageBoardPost`,
        SuperJSON.stringify({ type: "update", post })
      );

      return post;
    },
    {
      params: t.Object({
        slug: t.String(),
        postId: t.String(),
      }),
      body: t.Object({
        title: t.Optional(t.String()),
        content: t.Optional(t.Any()),
      }),
    }
  );
