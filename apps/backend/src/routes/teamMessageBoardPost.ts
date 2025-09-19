import { t } from "elysia";
import SuperJSON from "superjson";
import { createElysia } from "./elysia";
import { createRedis, db, redis } from "@/db";
import { log } from "@/log";
import { getFile } from "@/fs";
import { posthog } from "@/posthog";
import type { Cluster } from "ioredis";
import { tasks } from "@trigger.dev/sdk/v3";
import { AISummaryAndNotifyTask } from "@/trigger";
import { novu } from "@/novu";
import { convertToMarkdown } from "@/markdownConvert";
import { JSONContent } from "@tiptap/core";
import removeMarkdown from "remove-markdown";
import slugify from "slugify";
import { createId } from "@paralleldrive/cuid2";
import { createNewPostReplyTopicKey } from "@/notifications";
import { captureException } from "@sentry/node";

export const teamWithMemberIdAndSlug = (slug: string, id: string) => ({
  slug,
  members: {
    some: {
      member: {
        id,
      },
    },
  },
});

export const getPost = async (postId: string, slug: string, memberId: string) => {
  const post = await db.$transaction(async (tx) => {
    const { result: post } = await tx.teamMessageBoardPost.findFirst({
      where: { id: postId, team: teamWithMemberIdAndSlug(slug, memberId) },
      include: {
        author: {
          include: {
            user: true,
          },
        },
        team: true,
        subscribers: {
          where: {
            memberId: memberId,
          },
        },
      },
    });

    if (!post) {
      throw new Error("Post not found");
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
          throw new Error("Author not found");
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
        users: reactionUsers.find((reactionUser) => reactionUser.emoji === reaction.emoji)?.users,
      };
    });

    return { ...post, highCommenters: authors, commentCount, reactions: reactionsWithUsers };
  });

  post.author.user.imageUrl = post.author.user.image
    ? getFile({ key: post.author.user.image })
    : null;

  return post;
};

export const teamMessageBoardPostHandle = createElysia({
  tags: ["Team", "MessageBoardPost"],
  guardOrg: true,
  guardUser: true,
})
  .group(
    "/team/:slug/listenMessageBoardPost",
    { parse: () => null, params: t.Object({ slug: t.String() }) },
    (group) =>
      group
        .onError(({ error }) => {
          log.error({ error }, "Error in team message board post group");
        })
        .ws("/", {
          closeOnBackpressureLimit: true,
          params: t.Object({ slug: t.String() }),
          // for some god awful reason, now we NEED to use parse to get it to work.
          // could be the data fetching library but id rather refactor now and deal with the bugs than
          // do it later and make life miserable
          open: async (ws) => {
            const { slug } = ws.data.params;
            const { id } = ws.data.member;

            const { result: team } = await db.team.findFirst({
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

            (subRedis as Cluster).on("message", (channel, message) => {
              if (channel === `reintersect::team::${team.id}::messageBoardPost`) {
                ws.send({ message });
              }
            });

            // @ts-expect-error - we're doing some bullshit, it's fine
            ws.data.subRedis = subRedis;

            log.debug({ slug, id }, "team message board post ws opened");
          },
          message: async (ws, data) => {
            const { type } = data ?? { type: undefined };
            if (!type) return;

            if (type === "heartbeat") {
              ws.send({ type: "heartbeat" });
              return;
            }
          },
          close: async (ws) => {
            const { slug } = ws.data.params;

            const { result: team } = await db.team.findFirst({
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
  )
  .get(
    "/team/:slug/infiniteMessageBoardPost",
    async ({ query: { limit: queryLimit, cursor }, params: { slug }, member: { id } }) => {
      const { result: team } = await db.team.findFirst({
        where: teamWithMemberIdAndSlug(slug, id),
      });

      if (!team) {
        return new Response("Team not found", { status: 404 });
      }

      const limit = queryLimit ?? 50;

      const posts = await db.$transaction(async (tx) => {
        const { result: posts } = await tx.teamMessageBoardPost.findMany({
          where: { team: teamWithMemberIdAndSlug(slug, id) },
          include: {
            author: {
              include: {
                user: true,
              },
            },
            subscribers: {
              where: {
                memberId: id,
              },
            },
          },
          orderBy: {
            createdAt: "desc",
          },
          take: limit + 1,
          cursor: cursor ? { id: cursor } : undefined,
        });

        const postsWithCommentersAndReactions = await Promise.all(
          posts.map(async (post) => {
            const { result: comments } = await tx.teamMessageBoardPostComment.groupBy({
              by: ["authorId"],
              where: {
                postId: post.id,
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
                key: `teamMessageBoardPostCommentGroupBy::${post.id}`,
              },
            });

            const authors = await Promise.all(
              comments.map(async (comment) => {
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
                    key: `teamMessageBoardPostCommentGroupBy::${post.id}::${comment.authorId}`,
                  },
                })!;

                return author as NonNullable<typeof author>;
              })
            );

            const { result: commentCount } = await tx.teamMessageBoardPostComment.count({
              where: {
                postId: post.id,
              },
              cache: {
                ttl: 60 * 60,
                key: `teamMessageBoardPostCommentCount::${post.id}`,
              },
            });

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
                const { result: reactionWithUsers } =
                  await tx.teamMessageBoardPostReaction.findMany({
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

            return {
              ...post,
              highCommenters: authors,
              commentCount,
              reactions: reactionsWithUsers,
            };
          })
        );

        return postsWithCommentersAndReactions;
      });

      posts.forEach((post) => {
        post.author.user.imageUrl = post.author.user.image
          ? getFile({ key: post.author.user.image })
          : null;

        post.highCommenters.forEach((commenter) => {
          if (!commenter) return;

          commenter.image = commenter.image ? getFile({ key: commenter.image }) : null;
        });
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
        direction: t.Optional(t.Enum(t.Literal("forward"), t.Literal("backward"))),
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
        return new Response("Team not found", { status: 404 });
      }

      const post = await getPost(postId, slug, id);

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
    async ({ body: { title, content }, user, member, params: { slug } }) => {
      const { result: team } = await db.team.findFirst({
        where: {
          slug,
        },
        include: {
          members: {
            where: {
              memberId: member.id,
            },
          },
        },
      });

      if (!team) {
        return new Response("Team not found", { status: 404 });
      }

      const postTitle = slugify(removeMarkdown(convertToMarkdown(title as JSONContent, "title")), {
        lower: true,
        strict: true,
        trim: true,
      });
      const postId = `${postTitle}-${createId().slice(0, 8)}`;

      const { result: post } = await db.teamMessageBoardPost.create({
        data: {
          id: postId,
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

      const topicKey = createNewPostReplyTopicKey(team.orgId, team.id, post.id);
      await novu.topics.create(
        {
          key: topicKey,
        },
        topicKey
      );
      await novu.topics.subscriptions.create(
        {
          subscriberIds: [member.id],
        },
        topicKey,
        topicKey
      );
      await db.teamMessageBoardPostSubscriber.create({
        data: {
          postId: post.id,
          memberId: team.members[0].id,
          receiveNotifications: true,
        },
      });

      posthog.capture({
        distinctId: user.id,
        event: "message_board_post_created",
        properties: {
          $set_once: { message_board_post_created: true },
        },
        groups: {
          company: team.orgId,
          team: slug,
          postId: post.id,
        },
      });

      post.author.user.imageUrl = post.author.user.image
        ? getFile({ key: post.author.user.image })
        : null;

      redis.publish(
        `reintersect::team::${team.id}::messageBoardPost`,
        SuperJSON.stringify({ type: "create", post })
      );

      await tasks.trigger<AISummaryAndNotifyTask>(
        "create-ai-summary-and-notify",
        {
          teamId: team.id,
          postId: post.id,
          userId: user.id,
          orgId: team.orgId,
        },
        { idempotencyKey: `create-ai-summary-and-notify::${team.id}::${post.id}` }
      );

      return post;
    },
    {
      params: t.Object({
        slug: t.String(),
      }),
      body: t.Object({
        title: t.Any(),
        content: t.Any(),
      }),
    }
  )
  .delete(
    "/team/:slug/messageBoardPost/:postId",
    async ({ params: { slug, postId }, member: { id }, user }) => {
      const { result: team } = await db.team.findFirst({
        where: {
          slug,
        },
      });

      if (!team) {
        return new Response("Team not found", { status: 404 });
      }

      await db.teamMessageBoardPost.delete({
        where: { id: postId, team: teamWithMemberIdAndSlug(slug, id) },
      });

      try {
        const topicKey = createNewPostReplyTopicKey(team.orgId, team.id, postId);
        await novu.topics.delete(topicKey, topicKey);
      } catch (error) {
        captureException(error);
        log.warn({ error }, "Error deleting topic, could be that post doesn't have one");
      }

      posthog.capture({
        distinctId: user.id,
        event: "message_board_post_deleted",
        groups: {
          company: team.orgId,
          team: slug,
          postId,
        },
      });

      await redis.publish(
        `reintersect::team::${team.id}::messageBoardPost`,
        SuperJSON.stringify({ type: "delete", postId })
      );

      return { success: true };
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
    async ({ params: { slug, postId }, body: { title, content }, member: { id }, user }) => {
      const { result: team } = await db.team.findFirst({
        where: {
          slug,
        },
      });

      if (!team) {
        return new Response("Team not found", { status: 404 });
      }

      const { result: post } = await db.teamMessageBoardPost.update({
        where: { id: postId, team: teamWithMemberIdAndSlug(slug, id) },
        data: { title, content },
      });

      posthog.capture({
        distinctId: user.id,
        event: "message_board_post_updated",
        groups: {
          company: team.orgId,
          team: slug,
          postId,
        },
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
        title: t.Optional(t.Any()),
        content: t.Optional(t.Any()),
      }),
    }
  )
  .get(
    "/team/:slug/messageBoardPost/:postId/subscription",
    async ({ params: { postId }, member: { id } }) => {
      const { result: sub } = await db.teamMessageBoardPostSubscriber.findFirst({
        where: {
          postId,
          member: {
            memberId: id,
          },
        },
      });

      if (!sub) return false;

      return sub.receiveNotifications;
    },
    {
      params: t.Object({
        slug: t.String(),
        postId: t.String(),
      }),
    }
  )
  .delete(
    "/team/:slug/messageBoardPost/:postId/subscription",
    async ({ params: { slug, postId }, member: { id } }) => {
      const { result: sub } = await db.teamMessageBoardPostSubscriber.findFirst({
        where: {
          postId,
          member: {
            memberId: id,
          },
        },
      });

      if (!sub) return new Response("Not subscribed", { status: 404 });

      const { result: team } = await db.team.findFirst({
        where: teamWithMemberIdAndSlug(slug, id),
      });

      if (!team) return new Response("Team not found", { status: 404 });

      const topicKey = createNewPostReplyTopicKey(team.orgId, team.id, postId);
      await novu.topics.subscriptions.delete(
        {
          subscriberIds: [id],
        },
        topicKey
      );

      await db.teamMessageBoardPostSubscriber.update({
        where: { id: sub.id },
        data: {
          receiveNotifications: false,
        },
      });

      return { success: true };
    },
    {
      params: t.Object({
        slug: t.String(),
        postId: t.String(),
      }),
    }
  )
  .post(
    "/team/:slug/messageBoardPost/:postId/subscription",
    async ({ params: { slug, postId }, member: { id } }) => {
      const { result: team } = await db.team.findFirst({
        where: teamWithMemberIdAndSlug(slug, id),
        include: {
          members: {
            where: {
              memberId: id,
            },
          },
        },
      });

      if (!team) return new Response("Team not found", { status: 404 });

      const { result: sub } = await db.teamMessageBoardPostSubscriber.findFirst({
        where: {
          postId,
          member: {
            memberId: id,
          },
        },
      });

      if (sub && sub.receiveNotifications) return new Response("Already subscribed", { status: 400 });

      const topicKey = createNewPostReplyTopicKey(team.orgId, team.id, postId);
      await novu.topics.subscriptions.create(
        {
          subscriberIds: [id],
        },
        topicKey
      );

      await db.teamMessageBoardPostSubscriber.upsert({
        where: {
          id: sub?.id,
        },
        create: {
          postId,
          memberId: team.members[0].id,
          receiveNotifications: true,
        },
        update: {
          receiveNotifications: true,
        },
      });

      return { success: true };
    },
    {
      params: t.Object({
        slug: t.String(),
        postId: t.String(),
      }),
    }
  );
