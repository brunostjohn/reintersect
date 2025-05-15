import { t } from "elysia";
import SuperJSON from "superjson";
import { createElysia } from "./elysia";
import { db } from "@/db";
import { createPubSub } from "@/utils";
import { auth } from "@/auth";
import { getFile } from "@/fs";

export const messageHandle = createElysia({ guardOrg: true, guardUser: true })
  .get(
    "/message/:toMemberId",
    async ({ params: { toMemberId }, query: { cursor, limit }, member }) => {
      const messages = await db.memberChatMessage.findMany({
        where: {
          toMemberId,
          fromMemberId: member.id,
        },
        orderBy: {
          createdAt: "asc",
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
        },
        take: limit + 1,
        cursor: cursor ? { id: cursor } : undefined,
      });

      return {
        messages: messages.slice(0, limit).map((message) => ({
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
        })),
        nextCursor: messages[messages?.length - 1]?.id,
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
    "/message/:toMemberId",
    {
      params: t.Object({
        toMemberId: t.String(),
      }),
    },
    (group) =>
      group
        // .derive(async ({ request: { headers } }) => {
        //   const { session, user } = (await auth.api.getSession({ headers })) ?? {
        //     session: null,
        //     user: null,
        //   };

        //   const { invitations, members, ...org } = (await auth.api.getFullOrganization({
        //     headers,
        //   })) ?? {
        //     invitations: [],
        //     members: [],
        //   };

        //   const member = await db.member.findFirst({
        //     where: {
        //       userId: user?.id,
        //       organizationId: "id" in org ? org.id : undefined,
        //     },
        //   });

        //   return {
        //     session,
        //     user,
        //     org: Object.keys(org).length > 0 ? org : null,
        //     member,
        //   };
        // })
        .derive(async ({ member, params: { toMemberId } }) => {
          if (member.id === toMemberId) {
            throw new Error("You cannot listen to messages from yourself");
          }

          const memberCount = await db.member.count({
            where: {
              id: toMemberId,
            },
          });

          if (memberCount < 1) {
            throw new Error("Member not found");
          }

          const [idOne, idTwo] = [member.id, toMemberId].sort();

          const { pub, sub } = createPubSub(`chat::${idOne}::${idTwo}`);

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
          ]),
          response: t.Union([
            t.Object({
              type: t.Literal("message"),
              message: t.Any(),
            }),
            t.Object({
              type: t.Literal("typing"),
            }),
            t.Object({
              type: t.Literal("endTyping"),
            }),
          ]),
          open: async (ws) => {
            const { sub, org, user } = ws.data;

            if (!user || !org) {
              return ws.close(4403);
            }

            sub.on("message", (channel, message) => {
              if (channel === `chat::${ws.data.idOne}::${ws.data.idTwo}`) {
                ws.send({ message, type: "message" });
              }
            });
          },
          message: async (ws, { type, ...message }) => {
            const {
              pub,
              member,
              params: { toMemberId },
            } = ws.data;

            if (type === "typing") {
              pub.publish(
                `chat::${ws.data.idOne}::${ws.data.idTwo}`,
                SuperJSON.stringify({
                  type: "typing",
                  memberId: member.id,
                })
              );
              pub.set(
                `chat::${ws.data.idOne}::${ws.data.idTwo}::typing::${member.id}`,
                "true",
                "EX",
                1
              );
            }

            if (type === "endTyping") {
              pub.publish(
                `chat::${ws.data.idOne}::${ws.data.idTwo}`,
                SuperJSON.stringify({
                  type: "endTyping",
                  memberId: member.id,
                })
              );
              pub.del(`chat::${ws.data.idOne}::${ws.data.idTwo}::typing::${member.id}`);
            }

            if (type === "message" && "content" in message) {
              const newMessage = await db.memberChatMessage.create({
                data: {
                  toMemberId,
                  fromMemberId: member.id,
                  content: message.content,
                },
              });

              pub.publish(
                `chat::${ws.data.idOne}::${ws.data.idTwo}`,
                SuperJSON.stringify(newMessage)
              );
            }
          },
          close: async (ws) => {
            ws.data.sub.unsubscribe(`chat::${ws.data.idOne}::${ws.data.idTwo}`);
            await ws.data.sub.quit();
          },
        })
  );
