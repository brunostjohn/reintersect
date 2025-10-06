import { t } from "elysia";
import { createElysia } from "./elysia";
import { auth } from "@/auth";
import { db, redis } from "@/db";
import { MemberInvite } from "./member";
import { posthog } from "@/posthog";
import { getMeiliIndex } from "@/meilisearch";
import { log } from "@/log";

export const inviteHandle = createElysia({
  guardUser: true,
  guardOrg: false,
  detail: { tags: ["Invite"] },
}).post(
  "/invite/accept",
  async ({ body: { inviteId }, request: { headers } }) => {
    if (!inviteId.endsWith("rein")) {
      const inviteAcceptResult = await auth.api.acceptInvitation({
        body: { invitationId: inviteId },
        headers,
      });
      posthog.capture({
        distinctId: inviteAcceptResult!.member.userId,
        event: "invite_accepted",
        properties: {
          inviteId,
        },
      });
      if (!inviteAcceptResult) throw new Response("invite is invalid!", { status: 401 });

      const { result: member } = await db.member.findUnique({
        where: { id: inviteAcceptResult!.member.id },
        include: { user: true },
      });
      if (!member) throw new Response("member not found!", { status: 404 });

      if (member.user.firstName && member.user.lastName) {
        const task = await getMeiliIndex("members").addDocuments(
          [
            {
              id: member.id,
              userId: member.userId,
              firstName: member.user.firstName,
              lastName: member.user.lastName,
              subtitle: member.subtitle ?? undefined,
              createdAt: Math.floor(new Date(member.createdAt).getTime() / 1000),
              orgId: member.organizationId,
              name: `${member.user.firstName} ${member.user.lastName}`,
              email: member.user.email,
            },
          ],
          {
            primaryKey: "id",
          }
        );
        log.debug(task, "Added member to MeiliSearch");
      }

      return inviteAcceptResult;
    }

    // handle reactivated members
    const redisValue = await redis.get(`reintersect::invite::${inviteId}`);
    if (!redisValue) throw new Response("invite not found!", { status: 404 });
    const { memberId, role } = (await JSON.parse(redisValue)) as MemberInvite;
    const { result: member } = await db.member.findUnique({
      where: { id: memberId },
      include: { user: true },
    });
    if (!member) throw new Response("invite is invalid!", { status: 401 });
    await db.member.update({ where: { id: memberId }, data: { deactivated: false, role } });
    await redis.del(`reintersect::invite::${inviteId}`);

    posthog.capture({
      distinctId: member.user.id,
      event: "member_reactivated",
      properties: {
        memberId,
      },
    });

    if (member.user.firstName && member.user.lastName) {
      const task = await getMeiliIndex("members").addDocuments(
        [
          {
            id: member.id,
            userId: member.userId,
            firstName: member.user.firstName,
            lastName: member.user.lastName,
            subtitle: member.subtitle ?? undefined,
            orgId: member.organizationId,
            name: `${member.user.firstName} ${member.user.lastName}`,
            email: member.user.email,
            createdAt: Math.floor(new Date(member.createdAt).getTime() / 1000),
          },
        ],
        {
          primaryKey: "id",
        }
      );
      log.debug(task, "Added member to MeiliSearch");
    }
    return { SUCCESS: "OK", invitation: { organizationId: member.organizationId } };
  },
  { body: t.Object({ inviteId: t.String() }) }
);
