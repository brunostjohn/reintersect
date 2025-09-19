import { t } from "elysia";
import { createElysia } from "./elysia";
import { db, redis } from "@/db";
import { getFile } from "@/fs";
import { posthog } from "@/posthog";
import { createPubSub } from "@/utils";
import { log } from "@/log";
import { Cluster } from "ioredis";
import SuperJSON from "superjson";
import { getComment } from "./teamMessageBoardPostReaction";
import { getPost } from "./teamMessageBoardPost";
import { novu } from "@/novu";
import { createNewPostReplyTopicKey, NEW_POST_REPLY_WORKFLOW_ID } from "@/notifications";
import { captureException } from "@sentry/node";

export const postInTeamWithMemberIdAndSlug = (postId: string, slug: string, id: string) => ({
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
  detail: { tags: ["Team", "MessageBoardPost", "Comment"] },
})
  .group("/team/:slug/messageBoardPost/:postId", { parse: () => null }, (group) =>
    group
      .derive(async ({ params: { slug, postId }, member }) => {
        const { result: post } = await db.teamMessageBoardPost.findUnique({
          where: { ...postInTeamWithMemberIdAndSlug(postId, slug, member.id) },
        });

        if (!post) {
          return new Response("Post not found", { status: 404 });
        }

        const { pub, sub } = await createPubSub(
          `reintersect::teamMessageBoardPostComment::${postId}`,
          (err) => {
            log.error({ err, postId, slug, memberId: member.id }, "Error creating pubsub");
          }
        );

        return { post, pub, sub };
      })
      .onError(({ error }) => {
        log.error({ error }, "Error in team message board post comment group");
      })
      .ws("/listenComments", {
        closeOnBackpressureLimit: true,
        body: t.Union([
          t.Object({
            type: t.Literal("heartbeat"),
          }),
          t.Object({
            type: t.Literal("typing"),
          }),
          t.Object({
            type: t.Literal("endTyping"),
          }),
        ]),
        response: t.Union([
          t.Object({
            type: t.Literal("comment"),
            content: t.Any(),
          }),
          t.Object({
            type: t.Literal("heartbeat"),
          }),
        ]),
        error: ({ error }) => {
          log.error({ error }, "Error creating pubsub");
        },
        open: async (ws) => {
          const {
            post,
            member,
            user,
            params: { slug, postId },
          } = ws.data;

          if (!post) {
            log.error({ postId, slug, memberId: member.id }, "Post not found");
            return ws.close(4403);
          }

          if (ws.data.sub instanceof Cluster) {
            ws.data.sub.on("message", (channel, message) => {
              if (channel === `reintersect::teamMessageBoardPostComment::${post.id}`) {
                ws.send({ content: message, type: "comment" });
              }
            });
          } else {
            ws.data.sub.on("message", (channel, message) => {
              if (channel === `reintersect::teamMessageBoardPostComment::${post.id}`) {
                ws.send({ content: message, type: "comment" });
              }
            });
          }
        },
        message: async (ws, { type, ...message }) => {
          const {
            user,
            params: { postId },
            member,
          } = ws.data;

          if (type === "heartbeat") {
            await ws.send({ type: "heartbeat" });
          }

          if (type === "typing") {
            await ws.data.pub.publish(
              `reintersect::teamMessageBoardPostComment::${postId}`,
              SuperJSON.stringify({
                type: "typing",
                memberId: member.id,
                member,
                user: {
                  ...user,
                  imageUrl: user.image ? getFile({ key: user.image }) : null,
                },
              })
            );

            await ws.data.pub.hset(`reintersect::teamMessageBoardPostComment::${postId}::typing`, {
              [member.id]: "true",
            });

            await ws.data.pub.call(
              "HEXPIRE",
              `reintersect::teamMessageBoardPostComment::${postId}::typing`,
              10,
              "NX",
              "FIELDS",
              1,
              member.id
            );
          }

          if (type === "endTyping") {
            await ws.data.pub.publish(
              `reintersect::teamMessageBoardPostComment::${postId}`,
              SuperJSON.stringify({
                type: "endTyping",
                memberId: member.id,
                member,
                user: {
                  ...user,
                  imageUrl: user.image ? getFile({ key: user.image }) : null,
                },
              })
            );

            await ws.data.pub.hdel(
              `reintersect::teamMessageBoardPostComment::${postId}::typing`,
              member.id
            );
          }
        },
      })
  )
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
        return new Response("Post not found", { status: 404 });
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
          post: {
            select: { teamId: true },
          },
        },
        uncache: {
          uncacheKeys: [
            `teamMessageBoardPostCommentGroupBy::${postId}`,
            `teamMessageBoardPostCommentCount::${postId}`,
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

      await redis.publish(
        `reintersect::teamMessageBoardPostComment::${postId}`,
        SuperJSON.stringify({
          type: "createComment",
          comment,
        })
      );

      await redis.publish(
        `reintersect::team::${comment.post.teamId}::messageBoardPost`,
        SuperJSON.stringify({
          type: "update",
          post: await getPost(postId, slug, member.id),
        })
      );

      try {
        await novu.trigger({
          to: {
            type: "Topic",
            topicKey: createNewPostReplyTopicKey(org.id, post.teamId, post.id),
          },
          payload: {
            tenantId: org.id,
            circleId: post.teamId,
            postId: post.id,
            replyId: comment.id,
            userId: user.id,
          },
          workflowId: NEW_POST_REPLY_WORKFLOW_ID,
          actor: {
            subscriberId: member.id,
            email: user.email,
            firstName: user.firstName ?? undefined,
            lastName: user.lastName ?? undefined,
            avatar: user.image ? getFile({ key: user.image }) : undefined,
          },
        });
      } catch (error) {
        log.warn(
          { error },
          "Error creating post reply notification, could be that post doesn't have one"
        );
        captureException(error);
      }

      return comment;
    },
    {
      params: t.Object({ slug: t.String(), postId: t.String() }),
      body: t.Object({
        content: t.Any(),
        repliesToId: t.Optional(t.String()),
      }),
      afterResponse: async ({ params: { slug, postId }, member, org }) => {
        const { result: post } = await db.teamMessageBoardPost.findUnique({
          where: {
            ...postInTeamWithMemberIdAndSlug(postId, slug, member.id),
          },
        });

        if (!post) {
          return;
        }

        const { result: teamMember } = await db.teamMember.findFirst({
          where: {
            teamId: post.teamId,
            memberId: member.id,
          },
        });

        if (!teamMember) {
          return;
        }

        await db.$transaction(async (tx) => {
          const { result: sub } = await tx.teamMessageBoardPostSubscriber.findFirst({
            where: {
              postId,
              memberId: teamMember.id,
            },
            cache: {
              key: `teamMessageBoardPostSubscriberFindFirst::${postId}::${teamMember.id}`,
              ttl: 60 * 60,
            },
          });

          if (!sub) {
            const topicKey = createNewPostReplyTopicKey(org.id, post.teamId, post.id);
            await novu.topics.subscriptions.create(
              {
                subscriberIds: [member.id],
              },
              topicKey
            );
            await tx.teamMessageBoardPostSubscriber.create({
              data: {
                postId,
                memberId: teamMember.id,
                receiveNotifications: true,
              },
              uncache: {
                uncacheKeys: [
                  `teamMessageBoardPostSubscriberFindFirst::${postId}::${teamMember.id}`,
                ],
                hasPattern: true,
              },
            });
          }
        });
      },
    }
  )
  .get(
    "/team/:slug/messageBoardPost/:postId/comment/:commentId",
    async ({ params: { slug, postId, commentId }, member }) => {
      const { id } = member;

      const comment = await getComment(commentId);

      return comment;
    },
    {
      params: t.Object({ slug: t.String(), postId: t.String(), commentId: t.String() }),
    }
  )
  .get(
    "/team/:slug/messageBoardPost/:postId/infiniteComments",
    async ({ params: { postId, slug }, member: { id }, query: { cursor, limit } }) => {
      const commentsWithReactions = await db.$transaction(async (tx) => {
        const { result: comments } = await tx.teamMessageBoardPostComment.findMany({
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

        const commentsWithReactions = await Promise.all(
          comments.map(async (comment) => {
            const { result: reactions } = await tx.teamMessageBoardPostCommentReaction.groupBy({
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
                const { result: reactionWithUsers } =
                  await tx.teamMessageBoardPostCommentReaction.findMany({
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
                    reaction.createdByMember.member.user.imageUrl = reaction.createdByMember.member
                      .user.image
                      ? getFile({ key: reaction.createdByMember.member.user.image })
                      : null;

                    return reaction.createdByMember.member.user;
                  }),
                };
              })
            );

            return {
              ...comment,
              reactions: reactions.map((reaction) => ({
                emoji: reaction.emoji,
                users: reactionUsers.find((reactionUser) => reactionUser.emoji === reaction.emoji)
                  ?.users,
                count: reaction._count.emoji,
              })),
            };
          })
        );

        return commentsWithReactions;
      });

      commentsWithReactions.forEach((comment) => {
        comment.author.user.imageUrl = comment.author.user.image
          ? getFile({ key: comment.author.user.image })
          : null;
      });

      let nextCursor: typeof cursor | undefined;
      if (commentsWithReactions.length > limit) {
        const nextItem = commentsWithReactions.pop();
        nextCursor = nextItem!.id;
      }

      return { comments: commentsWithReactions, nextCursor };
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
    async ({ params: { slug, postId, commentId }, user, org, member }) => {
      const { id } = user;
      const { result: comment } = await db.teamMessageBoardPostComment.delete({
        where: {
          id: commentId,
          author: {
            userId: id,
          },
        },
        include: {
          post: {
            select: { teamId: true },
          },
        },
        uncache: {
          uncacheKeys: [
            `teamMessageBoardPostCommentGroupBy::${postId}`,
            `teamMessageBoardPostCommentCount::${postId}`,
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

      await redis.publish(
        `reintersect::teamMessageBoardPostComment::${postId}`,
        SuperJSON.stringify({
          type: "deleteComment",
          commentId,
        })
      );

      await redis.publish(
        `reintersect::team::${comment.post.teamId}::messageBoardPost`,
        SuperJSON.stringify({
          type: "update",
          post: await getPost(postId, slug, member.id),
        })
      );

      return comment;
    },
    {
      params: t.Object({ slug: t.String(), postId: t.String(), commentId: t.String() }),
    }
  );
