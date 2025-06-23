import { t } from "elysia";
import { createElysia } from "./elysia";
import { auth } from "@/auth";
import { db, redis } from "@/db";
import { MemberInvite } from "./member";

export const inviteHandle = createElysia({ guardUser: true, guardOrg: false }).post(
  "/invite/accept",
  async ({ body: { inviteId }, request: { headers } }) => {
    if (!inviteId.endsWith("rein")) {
      return auth.api.acceptInvitation({ body: { invitationId: inviteId }, headers });
    }

    // handle reactivated members
    const redisValue = await redis.get(`reintersect::invite::${inviteId}`);
    if (!redisValue) throw new Error("invite not found!");
    const { memberId, role } = (await JSON.parse(redisValue)) as MemberInvite;
    const { result: member } = await db.member.findUnique({
      where: { id: memberId },
      include: { user: true },
    });
    if (!member) throw new Error("invite is invalid!");
    await db.member.update({ where: { id: memberId }, data: { deactivated: false, role } });
    await redis.del(`reintersect::invite::${inviteId}`);

    return { SUCCESS: "OK" };
  },
  { body: t.Object({ inviteId: t.String() }) }
);
