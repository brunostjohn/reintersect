import Redis from "ioredis";
import { t } from "elysia";
import SuperJSON from "superjson";
import { db } from "@/db";
import { getFile } from "@/fs";
import { log } from "@/log";
import { createPubSub } from "@/utils";
import { createElysia } from "./elysia";

export const messageHandle = createElysia({
  guardOrg: true,
  guardUser: true,
  detail: { tags: ["Message"] },
})
  .get(
    "/message/:toMemberId",
    async ({ params: { toMemberId }, query: { cursor, limit }, member }) => {
      const { result: messages } = await db.memberChatMessage.findMany({
        where: {
          OR: [
            {
              toMemberId,
              fromMemberId: member.id,
            },
            { toMemberId: member.id, fromMemberId: toMemberId },
          ],
        },
        orderBy: {
          createdAt: "desc",
        },
        include: {
          fromMember: {
            include: {
              user: true,
            },
          },
          toMember: {
            include: {
              user: true,
            },
          },
          reactions: {
            include: {
              member: {
                include: {
                  user: true,
                },
              },
            },
          },
        },
        take: limit + 1,
        cursor: cursor ? { id: cursor } : undefined,
      });

      const messagesTransformed = messages.map((message) => ({
        ...message,
        fromMember: {
          ...message.fromMember,
          user: {
            ...message.fromMember.user,
            imageUrl: message.fromMember.user.image
              ? getFile({ key: message.fromMember.user.image })
              : null,
          },
        },
        toMember: {
          ...message.toMember,
          user: {
            ...message.toMember.user,
            imageUrl: message.toMember.user.image
              ? getFile({ key: message.toMember.user.image })
              : null,
          },
        },
      }));
      const nextCursor = messagesTransformed.length > limit ? messagesTransformed.pop()?.id : null;

      return {
        messages: messagesTransformed,
        nextCursor,
        hasMore: messages.length > limit,
      };
    },
    {
      params: t.Object({
        toMemberId: t.String(),
      }),
      query: t.Object({
        cursor: t.Optional(t.String()),
        limit: t.Number({ default: 10 }),
      }),
    }
  )
  .group(
    "/message/:toMemberId/listen",
    {
      params: t.Object({
        toMemberId: t.String(),
      }),
      parse: () => null,
    },
    (group) =>
      group
        .onError(({ error }) => {
          log.error({ error }, "Error in message group");
        })
        .derive(async ({ member, params: { toMemberId } }) => {
          if (member.id === toMemberId) {
            log.error(
              { memberId: member.id, toMemberId },
              "Rejecting user, you cannot listen to messages from yourself"
            );
            return new Response("You cannot listen to messages from yourself", { status: 400 });
          }

          const { result: memberCount } = await db.member.count({
            where: {
              id: toMemberId,
            },
          });

          if (memberCount < 1) {
            log.error({ memberId: member.id, toMemberId }, "Rejecting user, member not found");
            return new Response("Member not found", { status: 404 });
          }

          const [idOne, idTwo] = [member.id, toMemberId].sort();

          const { pub, sub } = await createPubSub(
            `reintersect::chat::${idOne}::${idTwo}`,
            (err) => {
              log.error({ memberId: member.id, toMemberId, err }, "Error creating pubsub");
            }
          );

          return { pub, sub, idOne, idTwo };
        })
        .ws("/", {
          body: t.Union([
            t.Object({
              type: t.Literal("message"),
              content: t.Any(),
            }),
            t.Object({
              type: t.Literal("typing"),
            }),
            t.Object({
              type: t.Literal("endTyping"),
            }),
            t.Object({
              type: t.Literal("heartbeat"),
            }),
            t.Object({
              type: t.Literal("reaction"),
              messageId: t.String(),
              reaction: t.String(),
            }),
            t.Object({
              type: t.Literal("removeReaction"),
              messageId: t.String(),
              reaction: t.String(),
            }),
          ]),
          response: t.Union([
            t.Object({
              type: t.Literal("message"),
              message: t.String(),
            }),
            t.Object({
              type: t.Literal("message"),
              message: t.String(),
            }),
            t.Object({
              type: t.Literal("heartbeat"),
            }),
            t.Object({
              type: t.Literal("reaction"),
              reaction: t.Object({
                id: t.String(),
                messageId: t.String(),
                emoji: t.String(),
                member: t.Object({
                  id: t.String(),
                  user: t.Object({
                    id: t.String(),
                  }),
                }),
              }),
            }),
            t.Object({
              type: t.Literal("removeReaction"),
              reaction: t.Object({
                id: t.String(),
                emoji: t.String(),
                messageId: t.String(),
                member: t.Object({
                  id: t.String(),
                  user: t.Object({
                    id: t.String(),
                  }),
                }),
              }),
            }),
            t.Object({
              type: t.Literal("typing"),
              memberId: t.String(),
            }),
            t.Object({
              type: t.Literal("endTyping"),
              memberId: t.String(),
            }),
          ]),
          closeOnBackpressureLimit: true,
          open: async (ws) => {
            const { sub, org, user } = ws.data;

            if (!user || !org) {
              log.error(
                { memberId: user?.id, orgId: org?.id },
                "Rejecting user, user or org not found"
              );
              return ws.close(4403);
            }

            log.info({ user, org }, "Opening ws");

            if (sub instanceof Redis.Cluster) {
              sub.on("message", (channel, message) => {
                if (channel === `reintersect::chat::${ws.data.idOne}::${ws.data.idTwo}`) {
                  ws.send({ message, type: "message" });
                }
              });
            } else {
              sub.on("message", (channel, message) => {
                if (channel === `reintersect::chat::${ws.data.idOne}::${ws.data.idTwo}`) {
                  ws.send({ message, type: "message" });
                }
              });
            }
          },
          message: async (ws, { type, ...message }) => {
            if (type === "heartbeat") {
              await ws.send({ type: "heartbeat" });
            }

            if (type === "typing") {
              await ws.data.pub.publish(
                `reintersect::chat::${ws.data.idOne}::${ws.data.idTwo}`,
                SuperJSON.stringify({
                  type: "typing",
                  memberId: ws.data.member.id,
                })
              );
              await ws.data.pub.set(
                `reintersect::chat::${ws.data.idOne}::${ws.data.idTwo}::typing::${ws.data.member.id}`,
                "true",
                "EX",
                1
              );
            }

            if (type === "endTyping") {
              await ws.data.pub.publish(
                `reintersect::chat::${ws.data.idOne}::${ws.data.idTwo}`,
                SuperJSON.stringify({
                  type: "endTyping",
                  memberId: ws.data.member.id,
                })
              );
              await ws.data.pub.del(
                `reintersect::chat::${ws.data.idOne}::${ws.data.idTwo}::typing::${ws.data.member.id}`
              );
            }

            if (type === "reaction" && "messageId" in message && "reaction" in message) {
              const { result: reactionExists } = await db.memberChatMessageReaction.count({
                where: {
                  messageId: message.messageId,
                  memberId: ws.data.member.id,
                  emoji: message.reaction,
                },
              });

              if (reactionExists > 0) {
                log.error(
                  {
                    memberId: ws.data.member.id,
                    toMemberId: ws.data.params.toMemberId,
                    messageId: message.messageId,
                    reaction: message.reaction,
                  },
                  "Reaction already exists"
                );
                return;
              }

              const { result: reaction } = await db.memberChatMessageReaction.create({
                data: {
                  messageId: message.messageId,
                  memberId: ws.data.member.id,
                  emoji: message.reaction,
                },
                include: {
                  member: {
                    include: {
                      user: true,
                    },
                  },
                },
              });

              await ws.data.pub.publish(
                `reintersect::chat::${ws.data.idOne}::${ws.data.idTwo}`,
                SuperJSON.stringify({
                  type: "reaction",
                  reaction,
                })
              );
            }

            if (type === "removeReaction" && "messageId" in message && "reaction" in message) {
              const { result: reaction } = await db.memberChatMessageReaction.findFirst({
                where: {
                  messageId: message.messageId,
                  memberId: ws.data.member.id,
                  emoji: message.reaction,
                },
              });

              if (!reaction) {
                log.error(
                  {
                    memberId: ws.data.member.id,
                    toMemberId: ws.data.params.toMemberId,
                    messageId: message.messageId,
                    reaction: message.reaction,
                  },
                  "Reaction not found"
                );
                return;
              }

              await db.memberChatMessageReaction.delete({
                where: {
                  id: reaction.id,
                },
                include: {
                  member: {
                    include: {
                      user: true,
                    },
                  },
                },
              });

              await ws.data.pub.publish(
                `reintersect::chat::${ws.data.idOne}::${ws.data.idTwo}`,
                SuperJSON.stringify({ type: "removeReaction", reaction })
              );
            }

            if (type === "message" && "content" in message) {
              try {
                const { result: newMessage } = await db.memberChatMessage.create({
                  data: {
                    toMemberId: ws.data.params.toMemberId,
                    fromMemberId: ws.data.member.id,
                    content: message.content,
                  },
                  include: {
                    toMember: {
                      include: {
                        user: true,
                      },
                    },
                    fromMember: {
                      include: {
                        user: true,
                      },
                    },
                  },
                });
                newMessage.fromMember.user.imageUrl = newMessage.fromMember.user.image
                  ? getFile({ key: newMessage.fromMember.user.image })
                  : null;
                newMessage.toMember.user.imageUrl = newMessage.toMember.user.image
                  ? getFile({ key: newMessage.toMember.user.image })
                  : null;
                await ws.data.pub.publish(
                  `reintersect::chat::${ws.data.idOne}::${ws.data.idTwo}`,
                  SuperJSON.stringify({ type: "endTyping", memberId: ws.data.member.id })
                );
                await ws.data.pub.del(
                  `reintersect::chat::${ws.data.idOne}::${ws.data.idTwo}::typing::${ws.data.member.id}`
                );
                await ws.data.pub.publish(
                  `reintersect::chat::${ws.data.idOne}::${ws.data.idTwo}`,
                  SuperJSON.stringify({ type: "message", message: newMessage })
                );
              } catch (e) {
                log.error(
                  { memberId: ws.data.member.id, toMemberId: ws.data.params.toMemberId, e },
                  "Error creating message"
                );
                return ws.close(4403);
              }
            }
          },
          close: async (ws) => {
            log.info(
              { memberId: ws.data.member.id, toMemberId: ws.data.params.toMemberId },
              "Closing ws"
            );
            await ws.data.sub.unsubscribe(`reintersect::chat::${ws.data.idOne}::${ws.data.idTwo}`);
            try {
              await ws.data.sub.quit();
            } catch (e) {
              log.error(
                { memberId: ws.data.member.id, toMemberId: ws.data.params.toMemberId, e },
                "Error quitting sub"
              );
            }
          },
          error: ({ error }) => {
            log.error({ error }, "Error in ws");
          },
        })
  );
