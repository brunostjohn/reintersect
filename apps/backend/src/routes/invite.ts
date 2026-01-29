import { t } from "elysia";
import { createElysia } from "./elysia";
import { auth } from "@/auth";
import { db, redis } from "@/db";
import { MemberInvite } from "./member";
import { posthog } from "@/posthog";
import { getMeiliIndex } from "@/meilisearch";
import { log } from "@/log";
import { validatePaid } from "@/utils";
import { stripe } from "@/stripe";

export const inviteHandle = createElysia({
  guardUser: true,
  guardOrg: false,
  detail: { tags: ["Invite"] },
}).post(
  "/invite/accept",
  async ({ body: { inviteId }, request: { headers } }) => {
    if (!inviteId.endsWith("rein")) {
      const invite = await auth.api.getInvitation({
        query: {
          id: inviteId,
        },
        headers,
      });

      const unpaid = await validatePaid(invite.organizationId);
      if (unpaid) return unpaid;

      const { result: subscription } = await db.subscription.findFirst({
        where: {
          referenceId: invite.organizationId,
          status: {
            in: ["active", "past_due"],
          },
        },
        orderBy: {
          createdAt: "desc",
        },
        take: 1,
      });

      if (!subscription || !subscription.stripeSubscriptionId)
        throw new Response("Unauthorized", { status: 401 });

      const {
        items: {
          data: [subItem],
        },
      } = await stripe.subscriptions.retrieve(subscription.stripeSubscriptionId);

      const inviteAcceptResult = await auth.api.acceptInvitation({
        body: { invitationId: inviteId },
        headers,
      });
      if (!inviteAcceptResult) throw new Response("invite is invalid!", { status: 401 });
      posthog.capture({
        distinctId: inviteAcceptResult!.member.userId,
        event: "invite_accepted",
        properties: {
          inviteId,
        },
      });

      const { result: membersCount } = await db.member.count({
        where: {
          organizationId: invite.organizationId,
          deactivated: false,
        },
      });

      await stripe.subscriptionItems.update(subItem.id, {
        quantity: membersCount,
      });

      const { result: member } = await db.member.findUnique({
        where: { id: inviteAcceptResult!.member.id },
        include: { user: true },
      });
      if (!member) throw new Response("member not found!", { status: 404 });

      const { result: waitlistMaybe } = await db.waitlist.findFirst({
        where: { email: member.user.email },
      });

      if (waitlistMaybe) {
        await db.waitlist.update({
          where: { id: waitlistMaybe.id },
          data: { accepted: true, acceptedAt: new Date(), updatedAt: new Date() },
        });
      }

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

    const unpaid = await validatePaid(member.organizationId);
    if (unpaid) return unpaid;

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
