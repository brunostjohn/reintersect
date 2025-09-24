import { t } from "elysia";
import { auth } from "@/auth";
import { createElysia } from "./elysia";
import { db, redis } from "@/db";
import { getFile } from "@/fs";
import { genOrgSlug, uploadOrgImage } from "@/utils";
import { posthog } from "@/posthog";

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
        return new Response("Failed to create organization", { status: 400 });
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

      // if (!invite && !inviteId.endsWith("rein"))
      return new Response("sorry bestie", {
        status: 404,
      });
    },
    {
      params: t.Object({
        inviteId: t.String(),
      }),
    }
  )
  .use(
    createElysia({ guardOrg: true, guardUser: true })
      .get(
        "/workspace/members",
        async ({ request: { headers }, member, query: { limit, page, search }, user }) => {
          const { success } = await auth.api.hasPermission({
            headers,
            body: { permission: { member: ["read"] } },
          });
          if (!success) {
            return new Response("Unauthorized", { status: 401 });
          }

          const { result: members } = await db.member.findMany({
            where: {
              organizationId: member.organizationId,
              user: search
                ? { email: { contains: search, mode: "insensitive" } }
                : { NOT: { id: user.id } },
              deactivated: false,
            },
            // prettier-ignore
            skip: Math.max(0, ((page - 1) * limit) - 1),
            take: page === 1 ? limit : limit + 1,
            orderBy: {
              createdAt: "desc",
            },
            include: {
              user: true,
            },
          });

          return {
            members: [
              ...(page === 1
                ? [
                    {
                      ...member,
                      user: { ...user, imageUrl: user.image },
                    },
                  ]
                : []),
              ...members
                .map((member) => ({
                  ...member,
                  user: {
                    ...member.user,
                    imageUrl: member.user.image ? getFile({ key: member.user.image }) : null,
                  },
                }))
                .slice(0, page === 1 ? limit - 1 : limit),
            ],
            hasNext: page === 1 ? members.length === limit : members.length === limit + 1,
          };
        },
        {
          query: t.Object({
            page: t.Number({ default: 1 }),
            limit: t.Number({ default: 10 }),
            search: t.Optional(t.String()),
          }),
        }
      )
      .patch(
        "/workspace/image",
        async ({ body: { image }, member, request: { headers } }) => {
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
          response: t.Object({
            key: t.String(),
          }),
        }
      )
  );
