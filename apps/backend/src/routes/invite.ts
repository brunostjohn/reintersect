import { t } from "elysia";
import { createElysia } from "./elysia";
import { auth } from "@/auth";
import { db, redis } from "@/db";
import { MemberInvite } from "./member";
import { posthog } from "@/posthog";
import { novu } from "@/novu";
import { getFile } from "@/fs";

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
        distinctId: inviteAcceptResult?.member.userId!,
        event: "invite_accepted",
        properties: {
          inviteId,
        },
      });
      if (!inviteAcceptResult) return new Response("invite is invalid!", { status: 401 });
      const { result: user } = await db.user.findUnique({
        where: { id: inviteAcceptResult.member.userId },
      });
      if (!user) return new Response("user not found!", { status: 401 });
      await novu.subscribers.create({
        subscriberId: inviteAcceptResult.member.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        avatar: user.image ? getFile({ key: user.image }) : undefined,
        data: {
          userId: user.id,
          orgId: inviteAcceptResult.member.organizationId,
        },
      });
      return inviteAcceptResult;
    }

    // handle reactivated members
    const redisValue = await redis.get(`reintersect::invite::${inviteId}`);
    if (!redisValue) return new Response("invite not found!", { status: 404 });
    const { memberId, role } = (await JSON.parse(redisValue)) as MemberInvite;
    const { result: member } = await db.member.findUnique({
      where: { id: memberId },
      include: { user: true },
    });
    if (!member) return new Response("invite is invalid!", { status: 401 });
    await db.member.update({ where: { id: memberId }, data: { deactivated: false, role } });
    await redis.del(`reintersect::invite::${inviteId}`);

    posthog.capture({
      distinctId: member.user.id,
      event: "member_reactivated",
      properties: {
        memberId,
      },
    });

    return { SUCCESS: "OK", invitation: { organizationId: member.organizationId } };
  },
  { body: t.Object({ inviteId: t.String() }) }
);
