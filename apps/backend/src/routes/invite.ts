import { error, t } from "elysia";
import { createElysia } from "./elysia";
import { auth } from "@/auth";
import { db, redis } from "@/db";
import { MemberInvite } from "./member";
import { posthog } from "@/posthog";

export const inviteHandle = createElysia({ guardUser: true, guardOrg: false }).post(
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
      if (!inviteAcceptResult) return error(401, "invite is invalid!");
      return inviteAcceptResult;
    }

    // handle reactivated members
    const redisValue = await redis.get(`reintersect::invite::${inviteId}`);
    if (!redisValue) return error(404, "invite not found!");
    const { memberId, role } = (await JSON.parse(redisValue)) as MemberInvite;
    const { result: member } = await db.member.findUnique({
      where: { id: memberId },
      include: { user: true },
    });
    if (!member) return error(401, "invite is invalid!");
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
