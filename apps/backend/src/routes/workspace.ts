import { t } from "elysia";
import { auth } from "@/auth";
import { createElysia } from "./elysia";
import { db, redis } from "@/db";
import { genOrgSlug, uploadOrgImage, validatePaid } from "@/utils";
import { posthog } from "@/posthog";
import { MemberInvite } from "./member";

export const workspaceHandle = createElysia({
  guardUser: true,
  guardOrg: false,
  detail: { tags: ["Workspace"] },
})
  .post(
    "/workspace",
    async ({ request: { headers }, body: { name, logo }, user }) => {
      const slug = await genOrgSlug(name);
      const org = await auth.api.createOrganization({ headers, body: { name, slug } });
      if (!org) {
        throw new Response("Failed to create organization", { status: 400 });
      }

      await redis.unlink(`reintersect::orgsForUser::${user.id}`);

      posthog.capture({
        distinctId: user.id,
        event: "workspace_created",
        groups: {
          company: org.id,
        },
      });

      if (logo) {
        const url = await uploadOrgImage(logo, org.id);
        await db.organization.update({
          where: { id: org.id },
          data: { logo: url },
        });

        posthog.capture({
          distinctId: user.id,
          event: "org_image_updated",
          properties: {
            while_creating_workspace: true,
          },
          groups: {
            company: org.id,
          },
        });
      }

      return org;
    },
    {
      body: t.Object({
        name: t.String(),
        logo: t.Optional(t.File()),
      }),
    }
  )
  .get(
    "/workspace/invite/:inviteId",
    async ({ params: { inviteId }, user: { id } }) => {
      // what i really want this to return is inviter profile image, invited workspace name+logo, and ig text or sum shi
      const { result: invite } = await db.invitation.findFirst({
        where: {
          id: inviteId,
          user: {
            id,
          },
        },
        include: {
          organization: true,
          user: true,
        },
      });

      if (invite)
        return {
          inviterProfile: invite.user.imageUrl,
          orgProfile: invite.organization.logoUrl,
          inviterFirstName: invite.user.firstName,
          inviterLastName: invite.user.lastName,
          orgName: invite.organization.name,
          inviteId,
        };

      if (!invite && !inviteId.endsWith("rein")) throw new Error("sorry bestie");

      const redisValue = await redis.get(`reintersect::invite::${inviteId}`);
      if (!redisValue) throw new Error("invite not found!");
      const { inviterId } = (await JSON.parse(redisValue)) as MemberInvite;
      const { result: memberInviter } = await db.member.findUnique({
        where: { id: inviterId },
        include: { user: true },
      });
      if (!memberInviter) throw new Error("inviter not found!");
      const { result: orgInviter } = await db.organization.findUnique({
        where: { id: memberInviter.organizationId },
      });
      if (!orgInviter) throw new Error("org inviter not found!");

      return {
        inviterProfile: memberInviter.user.imageUrl,
        orgProfile: orgInviter.logoUrl,
        inviterFirstName: memberInviter.user.firstName,
        inviterLastName: memberInviter.user.lastName,
        orgName: orgInviter.name,
        inviteId,
      };
    },
    {
      params: t.Object({
        inviteId: t.String(),
      }),
    }
  )
  .use(
    createElysia({ guardOrg: true, guardUser: true }).patch(
      "/workspace/image",
      async ({ body: { image }, member, request: { headers } }) => {
        const unpaid = await validatePaid(member.organizationId);
        if (unpaid) return unpaid;

        const hasPermission = await auth.api.hasPermission({
          headers,
          body: {
            permission: { organization: ["update"] },
          },
        });
        if (!hasPermission) {
          return new Response("Unauthorized", { status: 401 });
        }
        const key = await uploadOrgImage(image, member.organizationId);
        await db.organization.update({
          where: { id: member.organizationId },
          data: { logo: key },
        });
        posthog.capture({
          distinctId: member.userId,
          event: "workspace_image_updated",
          groups: {
            company: member.organizationId,
          },
        });

        return { key };
      },
      {
        body: t.Object({
          image: t.File(),
        }),
      }
    )
  );
